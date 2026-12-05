// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title KalibraPool
/// @notice Escrowed USDC pools for expert AI data labeling (RLHF).
///         A company locks a budget, experts stake to join, the operator posts a
///         cumulative Merkle root of earnings each epoch, the company can veto a
///         root during its challenge window, and experts claim the difference
///         between their cumulative entitlement and what they already claimed.
///         Check (honeypot) answers are recorded on chain by proof: the company's
///         committed gold answer plus the expert's own signed answer. Anyone can
///         record one, right or wrong. An expert is slashed only under the rule the
///         contract itself enforces: at least MIN_CHECKS recorded, at least
///         MIN_WRONG_CHECKS of them wrong, accuracy below MIN_CHECK_ACCURACY, and a
///         full challenge window since the last wrong one, in which the operator or
///         anyone holding the proofs records the expert's right answers too.
///         Slashed stake goes to a separate pot that can only pay experts through a
///         root; whatever is left of it when the pool closes goes to the treasury.
///         It never returns to the company, so a company gains nothing by slashing.
///         The company can veto at most MAX_VETOES roots per pool, and each veto
///         extends the pool's deadline so a corrected root can still be posted:
///         a company cannot keep experts unpaid by vetoing until the pool closes.
contract KalibraPool is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    uint16 public constant MAX_FEE_BPS = 1_000; // 10%
    uint64 public constant MIN_CHALLENGE_WINDOW = 60; // seconds
    uint64 public constant MAX_CHALLENGE_WINDOW = 7 days;
    uint8 public constant MAX_VETOES = 2;
    /// @notice The check-task rule, enforced here and mirrored by the operator's settlement.
    uint32 public constant MIN_CHECKS = 3;
    uint32 public constant MIN_WRONG_CHECKS = 2;
    uint32 public constant MIN_CHECK_ACCURACY = 80; // percent

    IERC20 public immutable usdc;

    address public treasury;
    uint16 public feeBps;

    struct Pool {
        address company;
        uint64 endTime; // after this, no new roots; stakes and leftovers can be withdrawn after the window
        uint64 challengeWindow; // seconds a posted root stays vetoable
        uint64 pendingPostedAt; // 0 if no pending root
        bool closed; // company withdrew the leftover budget
        uint8 vetoes; // roots the company has vetoed so far, at most MAX_VETOES
        uint64 closesAt; // endTime + challengeWindow, pushed back by each veto; roots, slashes and stakes stop here
        uint256 minStake;
        uint256 budget; // USDC the company put in to pay experts (deposits + top-ups, net of fee)
        uint256 slashed; // slashed stake: pays experts through roots, the rest goes to the treasury, never to the company
        uint256 claimed; // total USDC claimed by experts
        uint256 totalStaked;
        bytes32 root; // finalized cumulative root
        uint256 rootTotal; // sum of all cumulative amounts in `root`
        bytes32 pendingRoot;
        uint256 pendingTotal;
        bytes32 honeypotHash; // Merkle root of the honeypot answers: leaves (taskKey, choice, salt), revealed one by one when slashing
        string metadataURI; // task description, leaf list JSON location, etc.
    }

    uint256 public poolCount;
    mapping(uint256 => Pool) internal _pools;
    mapping(uint256 => mapping(address => uint256)) public stakeOf;
    mapping(uint256 => mapping(address => uint256)) public claimedOf;

    /// @notice One expert's recorded check answers in one pool.
    struct CheckTally {
        uint32 right;
        uint32 wrong;
        uint32 wrongAtLastSlash; // `wrong` when they were last slashed: each slash needs a new wrong answer
        uint64 lastWrongAt; // a slash waits a full challenge window after this, for the right answers to be recorded
    }

    /// @notice poolId => expert => taskKey => 0 not recorded, 1 right, 2 wrong.
    mapping(uint256 => mapping(address => mapping(bytes32 => uint8))) public checkOf;
    mapping(uint256 => mapping(address => CheckTally)) public tallyOf;

    /// @notice Everything `recordChecks` needs to prove what an expert answered on a check task.
    /// @param taskKey keccak256 of the task id string.
    /// @param goldChoice The committed correct answer (1 = A, 2 = B).
    /// @param goldSalt Per-task salt of the honeypot leaf, so unrevealed honeypots stay hidden.
    /// @param goldProof Proof of (taskKey, goldChoice, goldSalt) against the pool's honeypotHash.
    /// @param answersRoot Root of the answer batch the expert signed: leaves (taskKey, choice).
    /// @param signedAt The time field of the expert's signed message, in milliseconds.
    /// @param signature The expert's EIP-191 signature over the Kalibra submit-answers message.
    /// @param expertChoice The answer the expert gave (1 = A, 2 = B).
    /// @param answerProof Proof of (taskKey, expertChoice) against answersRoot.
    struct HoneypotProof {
        bytes32 taskKey;
        uint8 goldChoice;
        bytes32 goldSalt;
        bytes32[] goldProof;
        bytes32 answersRoot;
        uint256 signedAt;
        bytes signature;
        uint8 expertChoice;
        bytes32[] answerProof;
    }

    event PoolCreated(
        uint256 indexed poolId,
        address indexed company,
        uint256 deposit,
        uint256 fee,
        uint256 minStake,
        uint64 endTime,
        uint64 challengeWindow,
        bytes32 honeypotHash,
        string metadataURI
    );
    event ToppedUp(uint256 indexed poolId, address indexed from, uint256 amount);
    event Staked(uint256 indexed poolId, address indexed expert, uint256 amount);
    event StakeWithdrawn(uint256 indexed poolId, address indexed expert, uint256 amount);
    event CheckRecorded(
        uint256 indexed poolId, address indexed expert, bytes32 taskKey, bool correct, uint32 right, uint32 wrong
    );
    event Slashed(uint256 indexed poolId, address indexed expert, uint256 amount, uint32 right, uint32 wrong);
    event RootPosted(uint256 indexed poolId, bytes32 root, uint256 total, uint64 finalizesAt);
    event RootFinalized(uint256 indexed poolId, bytes32 root, uint256 total);
    event RootVetoed(uint256 indexed poolId, bytes32 root, uint8 vetoes, uint64 closesAt);
    event Claimed(uint256 indexed poolId, address indexed expert, uint256 amount, uint256 cumulative);
    event PoolClosed(uint256 indexed poolId, uint256 refund, uint256 slashedToTreasury);
    event FeeUpdated(address treasury, uint16 feeBps);

    error InvalidParams();
    error UnknownPool();
    error NotCompany();
    error PoolEnded();
    error PoolNotEnded();
    error PoolIsClosed();
    error StakeTooLow();
    error NothingToWithdraw();
    error NoPendingRoot();
    error ChallengeWindowOver();
    error RootTotalTooHigh();
    error RootTotalDecreased();
    error InvalidProof();
    error NothingToClaim();
    error ExceedsRootTotal();
    error NothingToSlash();
    error VetoLimitReached();
    error BadHoneypotProof();
    error BadAnswerProof();
    error BadAnswerSignature();
    error AlreadyRecorded();
    error SlashRuleNotMet();
    error DefenseWindowOpen();

    constructor(IERC20 usdc_, address admin, address operator, address treasury_, uint16 feeBps_) {
        if (address(usdc_) == address(0) || admin == address(0) || treasury_ == address(0)) revert InvalidParams();
        if (feeBps_ > MAX_FEE_BPS) revert InvalidParams();
        usdc = usdc_;
        treasury = treasury_;
        feeBps = feeBps_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        if (operator != address(0)) _grantRole(OPERATOR_ROLE, operator);
    }

    // ------------------------------------------------------------------
    // Company
    // ------------------------------------------------------------------

    /// @notice Open a pool and lock `deposit` USDC in escrow. A platform fee is taken from the deposit.
    function createPool(
        uint256 deposit,
        uint256 minStake,
        uint64 endTime,
        uint64 challengeWindow,
        bytes32 honeypotHash,
        string calldata metadataURI
    ) external nonReentrant returns (uint256 poolId) {
        // A zero stake would make slashing toothless and the honeypot root is what slashing proves against.
        if (deposit == 0 || minStake == 0 || honeypotHash == bytes32(0) || endTime <= block.timestamp) {
            revert InvalidParams();
        }
        if (challengeWindow < MIN_CHALLENGE_WINDOW || challengeWindow > MAX_CHALLENGE_WINDOW) revert InvalidParams();

        uint256 fee = (deposit * feeBps) / 10_000;
        poolId = ++poolCount;
        Pool storage p = _pools[poolId];
        p.company = msg.sender;
        p.endTime = endTime;
        p.challengeWindow = challengeWindow;
        p.closesAt = endTime + challengeWindow;
        p.minStake = minStake;
        p.budget = deposit - fee;
        p.honeypotHash = honeypotHash;
        p.metadataURI = metadataURI;

        emit PoolCreated(
            poolId, msg.sender, deposit, fee, minStake, endTime, challengeWindow, honeypotHash, metadataURI
        );

        usdc.safeTransferFrom(msg.sender, address(this), deposit);
        if (fee > 0) usdc.safeTransfer(treasury, fee);
    }

    /// @notice Add USDC to a pool budget (company top-up, or dataset sales revenue routed as royalties).
    function topUp(uint256 poolId, uint256 amount) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (p.closed) revert PoolIsClosed();
        if (amount == 0) revert InvalidParams();
        p.budget += amount;
        emit ToppedUp(poolId, msg.sender, amount);
        usdc.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Company rejects the pending root during its challenge window, at most MAX_VETOES times per pool.
    ///         The money stays in escrow, and the deadline moves so that the operator has a full challenge
    ///         window to post a corrected root: a veto delays a payout, it cannot cancel one.
    function vetoRoot(uint256 poolId) external {
        Pool storage p = _pool(poolId);
        if (msg.sender != p.company) revert NotCompany();
        if (p.pendingPostedAt == 0) revert NoPendingRoot();
        if (block.timestamp >= uint256(p.pendingPostedAt) + p.challengeWindow) revert ChallengeWindowOver();
        if (p.vetoes >= MAX_VETOES) revert VetoLimitReached();
        bytes32 vetoed = p.pendingRoot;
        _clearPending(p);
        p.vetoes += 1;
        // Room to repost (one window) plus the reposted root's own window.
        uint64 floor = uint64(block.timestamp) + 2 * p.challengeWindow;
        if (p.closesAt < floor) p.closesAt = floor;
        emit RootVetoed(poolId, vetoed, p.vetoes, p.closesAt);
    }

    /// @notice After the pool ends and the last root is final, the company takes back what no root assigned.
    function closePool(uint256 poolId) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (msg.sender != p.company) revert NotCompany();
        if (p.closed) revert PoolIsClosed();
        if (block.timestamp < p.closesAt) revert PoolNotEnded();
        _finalize(poolId, p);
        // A pending root that was posted late is still inside its window: wait for it.
        if (p.pendingPostedAt != 0) revert PoolNotEnded();

        p.closed = true;
        // Roots draw on the budget first, then on the slashed pot. The company gets back only its own unused
        // budget; the unused slashed pot goes to the treasury.
        uint256 fromSlashed = p.rootTotal > p.budget ? p.rootTotal - p.budget : 0;
        uint256 refund = p.budget - (p.rootTotal - fromSlashed);
        uint256 toTreasury = p.slashed - fromSlashed;
        p.budget = p.rootTotal;
        p.slashed = 0;
        emit PoolClosed(poolId, refund, toTreasury);
        if (refund > 0) usdc.safeTransfer(p.company, refund);
        if (toTreasury > 0) usdc.safeTransfer(treasury, toTreasury);
    }

    // ------------------------------------------------------------------
    // Expert
    // ------------------------------------------------------------------

    function stake(uint256 poolId, uint256 amount) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (block.timestamp >= p.endTime || p.closed) revert PoolEnded();
        if (amount == 0) revert InvalidParams();
        uint256 newStake = stakeOf[poolId][msg.sender] + amount;
        if (newStake < p.minStake) revert StakeTooLow();
        stakeOf[poolId][msg.sender] = newStake;
        p.totalStaked += amount;
        emit Staked(poolId, msg.sender, amount);
        usdc.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Stakes unlock once the pool has ended and the last challenge window has passed.
    function withdrawStake(uint256 poolId) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (block.timestamp < p.closesAt) revert PoolNotEnded();
        uint256 amount = stakeOf[poolId][msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        stakeOf[poolId][msg.sender] = 0;
        p.totalStaked -= amount;
        emit StakeWithdrawn(poolId, msg.sender, amount);
        usdc.safeTransfer(msg.sender, amount);
    }

    /// @notice Claim `cumulativeAmount - claimedOf` against the finalized root.
    function claim(uint256 poolId, uint256 cumulativeAmount, bytes32[] calldata proof) external nonReentrant {
        Pool storage p = _pool(poolId);
        _finalize(poolId, p);

        bytes32 leaf = leafOf(poolId, msg.sender, cumulativeAmount);
        if (!MerkleProof.verifyCalldata(proof, p.root, leaf)) revert InvalidProof();

        uint256 already = claimedOf[poolId][msg.sender];
        if (cumulativeAmount <= already) revert NothingToClaim();
        uint256 amount = cumulativeAmount - already;
        if (p.claimed + amount > p.rootTotal) revert ExceedsRootTotal();

        claimedOf[poolId][msg.sender] = cumulativeAmount;
        p.claimed += amount;
        emit Claimed(poolId, msg.sender, amount, cumulativeAmount);
        usdc.safeTransfer(msg.sender, amount);
    }

    // ------------------------------------------------------------------
    // Operator
    // ------------------------------------------------------------------

    /// @notice Post a new cumulative root. `total` is the sum of every cumulative amount in the tree,
    ///         so anyone with the published leaf list can recompute both values.
    function postRoot(uint256 poolId, bytes32 newRoot, uint256 total) external onlyRole(OPERATOR_ROLE) {
        Pool storage p = _pool(poolId);
        if (p.closed) revert PoolIsClosed();
        if (block.timestamp >= p.closesAt) revert PoolEnded();
        if (newRoot == bytes32(0)) revert InvalidParams();
        _finalize(poolId, p);
        if (total > p.budget + p.slashed) revert RootTotalTooHigh();
        // Cumulative: a new root can never pay out less in total than one already final.
        if (total < p.rootTotal) revert RootTotalDecreased();

        p.pendingRoot = newRoot;
        p.pendingTotal = total;
        p.pendingPostedAt = uint64(block.timestamp);
        emit RootPosted(poolId, newRoot, total, uint64(block.timestamp) + p.challengeWindow);
    }

    /// @notice Record what an expert answered on check tasks. Anyone may call it: each proof is the company's
    ///         committed gold answer and the expert's own signed answer, so no trust in the caller is needed.
    ///         Right answers count as much as wrong ones, so a caller cannot pick only the wrong ones: the
    ///         operator records every check answer each epoch, and a slash waits a full challenge window.
    function recordChecks(uint256 poolId, address expert, HoneypotProof[] calldata hs) external {
        Pool storage p = _pool(poolId);
        if (p.closed) revert PoolIsClosed();
        if (block.timestamp >= p.closesAt) revert PoolEnded();
        CheckTally storage t = tallyOf[poolId][expert];
        for (uint256 i; i < hs.length; i++) {
            HoneypotProof calldata h = hs[i];
            if (checkOf[poolId][expert][h.taskKey] != 0) revert AlreadyRecorded();
            bytes32 goldLeaf = keccak256(bytes.concat(keccak256(abi.encode(h.taskKey, h.goldChoice, h.goldSalt))));
            if (!MerkleProof.verifyCalldata(h.goldProof, p.honeypotHash, goldLeaf)) revert BadHoneypotProof();
            bytes32 answerLeaf = keccak256(bytes.concat(keccak256(abi.encode(h.taskKey, h.expertChoice))));
            if (!MerkleProof.verifyCalldata(h.answerProof, h.answersRoot, answerLeaf)) revert BadAnswerProof();
            if (ECDSA.recover(answersDigest(poolId, h.answersRoot, h.signedAt), h.signature) != expert) {
                revert BadAnswerSignature();
            }
            bool correct = h.expertChoice == h.goldChoice;
            checkOf[poolId][expert][h.taskKey] = correct ? 1 : 2;
            if (correct) {
                t.right += 1;
            } else {
                t.wrong += 1;
                t.lastWrongAt = uint64(block.timestamp);
            }
            emit CheckRecorded(poolId, expert, h.taskKey, correct, t.right, t.wrong);
        }
    }

    /// @notice Slash an expert whose recorded check answers break the rule: at least MIN_CHECKS recorded, at
    ///         least MIN_WRONG_CHECKS wrong, accuracy below MIN_CHECK_ACCURACY, a new wrong answer since their
    ///         last slash, and a full challenge window since that answer was recorded. Anyone may call it.
    ///         It costs at most minStake, and the USDC goes to the slashed pot, never to the company.
    function slash(uint256 poolId, address expert) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (p.closed) revert PoolIsClosed();
        // Same deadline as withdrawStake: once stakes unlock, they can no longer be slashed.
        if (block.timestamp >= p.closesAt) revert PoolEnded();
        CheckTally storage t = tallyOf[poolId][expert];
        uint256 n = uint256(t.right) + t.wrong;
        if (
            n < MIN_CHECKS || t.wrong < MIN_WRONG_CHECKS || uint256(t.right) * 100 >= n * MIN_CHECK_ACCURACY
                || t.wrong <= t.wrongAtLastSlash
        ) revert SlashRuleNotMet();
        if (block.timestamp < uint256(t.lastWrongAt) + p.challengeWindow) revert DefenseWindowOpen();

        uint256 s = stakeOf[poolId][expert];
        uint256 amount = s < p.minStake ? s : p.minStake;
        if (amount == 0) revert NothingToSlash();
        t.wrongAtLastSlash = t.wrong;
        stakeOf[poolId][expert] = s - amount;
        p.totalStaked -= amount;
        p.slashed += amount;
        emit Slashed(poolId, expert, amount, t.right, t.wrong);
    }

    // ------------------------------------------------------------------
    // Admin
    // ------------------------------------------------------------------

    function setFee(address treasury_, uint16 feeBps_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (treasury_ == address(0) || feeBps_ > MAX_FEE_BPS) revert InvalidParams();
        treasury = treasury_;
        feeBps = feeBps_;
        emit FeeUpdated(treasury_, feeBps_);
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    /// @notice Leaf format, compatible with OpenZeppelin StandardMerkleTree(["uint256","address","uint256"]).
    function leafOf(uint256 poolId, address account, uint256 cumulativeAmount) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(poolId, account, cumulativeAmount))));
    }

    /// @notice The EIP-191 digest of the message an expert signs to submit a batch of answers.
    ///         Byte for byte the string web/src/lib/signing.ts builds with actionMessage("submit-answers", ...),
    ///         whose payload is {"answersRoot":"0x..."}. The chain id and this contract's address are part of
    ///         the message, so a signature for one deployment proves nothing on another.
    function answersDigest(uint256 poolId, bytes32 answersRoot, uint256 signedAt) public view returns (bytes32) {
        bytes32 payloadHash = keccak256(bytes.concat('{"answersRoot":"', _hex32(answersRoot), '"}'));
        bytes memory message = bytes.concat(
            "Kalibra\nchain: ",
            _dec(block.chainid),
            "\ncontract: ",
            _hexAddr(address(this)),
            "\naction: submit-answers\npool: ",
            _dec(poolId),
            "\npayload: ",
            _hex32(payloadHash),
            "\ntime: ",
            _dec(signedAt)
        );
        return keccak256(bytes.concat("\x19Ethereum Signed Message:\n", _dec(message.length), message));
    }

    /// @notice Pool state with a pending root that has passed its window reported as final.
    function getPool(uint256 poolId) external view returns (Pool memory p) {
        p = _pools[poolId];
        if (p.company == address(0)) revert UnknownPool();
        if (p.pendingPostedAt != 0 && block.timestamp >= uint256(p.pendingPostedAt) + p.challengeWindow) {
            p.root = p.pendingRoot;
            p.rootTotal = p.pendingTotal;
            p.pendingRoot = bytes32(0);
            p.pendingTotal = 0;
            p.pendingPostedAt = 0;
        }
    }

    // ------------------------------------------------------------------
    // Internal
    // ------------------------------------------------------------------

    function _pool(uint256 poolId) internal view returns (Pool storage p) {
        p = _pools[poolId];
        if (p.company == address(0)) revert UnknownPool();
    }

    function _finalize(uint256 poolId, Pool storage p) internal {
        if (p.pendingPostedAt != 0 && block.timestamp >= uint256(p.pendingPostedAt) + p.challengeWindow) {
            p.root = p.pendingRoot;
            p.rootTotal = p.pendingTotal;
            emit RootFinalized(poolId, p.pendingRoot, p.pendingTotal);
            _clearPending(p);
        }
    }

    function _clearPending(Pool storage p) internal {
        p.pendingRoot = bytes32(0);
        p.pendingTotal = 0;
        p.pendingPostedAt = 0;
    }

    /// @dev Decimal string of `v`. (OpenZeppelin's Strings needs an Osaka EVM, which Avalanche does not run yet.)
    function _dec(uint256 v) internal pure returns (bytes memory out) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) {
            len++;
        }
        out = new bytes(len);
        for (; v != 0; v /= 10) {
            out[--len] = bytes1(uint8(48 + (v % 10)));
        }
    }

    /// @dev "0x" plus 40 lowercase hex digits.
    function _hexAddr(address a) internal pure returns (bytes memory out) {
        bytes16 digits = "0123456789abcdef";
        bytes20 v = bytes20(a);
        out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i; i < 20; i++) {
            out[2 + 2 * i] = digits[uint8(v[i]) >> 4];
            out[3 + 2 * i] = digits[uint8(v[i]) & 0x0f];
        }
    }

    /// @dev "0x" plus 64 lowercase hex digits, as viem prints a bytes32.
    function _hex32(bytes32 v) internal pure returns (bytes memory out) {
        bytes16 digits = "0123456789abcdef";
        out = new bytes(66);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i; i < 32; i++) {
            out[2 + 2 * i] = digits[uint8(v[i]) >> 4];
            out[3 + 2 * i] = digits[uint8(v[i]) & 0x0f];
        }
    }
}
