// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title KalibraPool
/// @notice Escrowed USDC pools for expert AI data labeling (RLHF).
///         A company locks a budget, experts stake to join, the operator posts a
///         cumulative Merkle root of earnings each epoch, the company can veto a
///         root during its challenge window, and experts claim the difference
///         between their cumulative entitlement and what they already claimed.
///         Experts that fail honeypot (gold standard) tasks get slashed; the
///         slashed stake is added back to the pool budget.
contract KalibraPool is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    uint16 public constant MAX_FEE_BPS = 1_000; // 10%
    uint64 public constant MIN_CHALLENGE_WINDOW = 60; // seconds
    uint64 public constant MAX_CHALLENGE_WINDOW = 7 days;

    IERC20 public immutable usdc;

    address public treasury;
    uint16 public feeBps;

    struct Pool {
        address company;
        uint64 endTime; // after this, no new roots; stakes and leftovers can be withdrawn after the window
        uint64 challengeWindow; // seconds a posted root stays vetoable
        uint64 pendingPostedAt; // 0 if no pending root
        bool closed; // company withdrew the leftover budget
        uint256 minStake;
        uint256 budget; // USDC available to pay experts (deposits + top-ups + slashes, net of fee)
        uint256 claimed; // total USDC claimed by experts
        uint256 totalStaked;
        bytes32 root; // finalized cumulative root
        uint256 rootTotal; // sum of all cumulative amounts in `root`
        bytes32 pendingRoot;
        uint256 pendingTotal;
        bytes32 honeypotHash; // commitment to the honeypot answer set, revealed off chain after the pool
        string metadataURI; // task description, leaf list JSON location, etc.
    }

    uint256 public poolCount;
    mapping(uint256 => Pool) internal _pools;
    mapping(uint256 => mapping(address => uint256)) public stakeOf;
    mapping(uint256 => mapping(address => uint256)) public claimedOf;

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
    event Slashed(uint256 indexed poolId, address indexed expert, uint256 amount, bytes32 reason);
    event RootPosted(uint256 indexed poolId, bytes32 root, uint256 total, uint64 finalizesAt);
    event RootFinalized(uint256 indexed poolId, bytes32 root, uint256 total);
    event RootVetoed(uint256 indexed poolId, bytes32 root);
    event Claimed(uint256 indexed poolId, address indexed expert, uint256 amount, uint256 cumulative);
    event PoolClosed(uint256 indexed poolId, uint256 refund);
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
    error SlashTooHigh();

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
        if (deposit == 0 || endTime <= block.timestamp) revert InvalidParams();
        if (challengeWindow < MIN_CHALLENGE_WINDOW || challengeWindow > MAX_CHALLENGE_WINDOW) revert InvalidParams();

        uint256 fee = (deposit * feeBps) / 10_000;
        poolId = ++poolCount;
        Pool storage p = _pools[poolId];
        p.company = msg.sender;
        p.endTime = endTime;
        p.challengeWindow = challengeWindow;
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

    /// @notice Company rejects the pending root during its challenge window.
    function vetoRoot(uint256 poolId) external {
        Pool storage p = _pool(poolId);
        if (msg.sender != p.company) revert NotCompany();
        if (p.pendingPostedAt == 0) revert NoPendingRoot();
        if (block.timestamp >= uint256(p.pendingPostedAt) + p.challengeWindow) revert ChallengeWindowOver();
        bytes32 vetoed = p.pendingRoot;
        _clearPending(p);
        emit RootVetoed(poolId, vetoed);
    }

    /// @notice After the pool ends and the last root is final, the company takes back what no root assigned.
    function closePool(uint256 poolId) external nonReentrant {
        Pool storage p = _pool(poolId);
        if (msg.sender != p.company) revert NotCompany();
        if (p.closed) revert PoolIsClosed();
        if (block.timestamp < uint256(p.endTime) + p.challengeWindow) revert PoolNotEnded();
        _finalize(poolId, p);
        // A pending root that was posted late is still inside its window: wait for it.
        if (p.pendingPostedAt != 0) revert PoolNotEnded();

        p.closed = true;
        uint256 refund = p.budget - p.rootTotal;
        p.budget = p.rootTotal;
        emit PoolClosed(poolId, refund);
        if (refund > 0) usdc.safeTransfer(p.company, refund);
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
        if (block.timestamp < uint256(p.endTime) + p.challengeWindow) revert PoolNotEnded();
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
        if (block.timestamp >= uint256(p.endTime) + p.challengeWindow) revert PoolEnded();
        if (newRoot == bytes32(0)) revert InvalidParams();
        _finalize(poolId, p);
        if (total > p.budget) revert RootTotalTooHigh();
        // Cumulative: a new root can never pay out less in total than one already final.
        if (total < p.rootTotal) revert RootTotalDecreased();

        p.pendingRoot = newRoot;
        p.pendingTotal = total;
        p.pendingPostedAt = uint64(block.timestamp);
        emit RootPosted(poolId, newRoot, total, uint64(block.timestamp) + p.challengeWindow);
    }

    /// @notice Slash an expert that failed honeypot tasks. The stake goes to the pool budget.
    function slash(uint256 poolId, address expert, uint256 amount, bytes32 reason) external onlyRole(OPERATOR_ROLE) {
        Pool storage p = _pool(poolId);
        if (p.closed) revert PoolIsClosed();
        // Same deadline as withdrawStake: once stakes unlock, they can no longer be slashed.
        if (block.timestamp >= uint256(p.endTime) + p.challengeWindow) revert PoolEnded();
        uint256 s = stakeOf[poolId][expert];
        if (amount == 0 || amount > s) revert SlashTooHigh();
        stakeOf[poolId][expert] = s - amount;
        p.totalStaked -= amount;
        p.budget += amount;
        emit Slashed(poolId, expert, amount, reason);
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
}
