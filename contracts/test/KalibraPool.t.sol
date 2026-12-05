// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {KalibraPool} from "../src/KalibraPool.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract KalibraPoolTest is Test {
    KalibraPool pool;
    MockUSDC usdc;

    address admin = makeAddr("admin");
    address operator = makeAddr("operator");
    address treasury = makeAddr("treasury");
    address company = makeAddr("company");
    address alice = makeAddr("alice");
    address bob;
    uint256 bobKey;
    address mallory = makeAddr("mallory");

    uint16 constant FEE = 250; // 2.5%
    uint256 constant DEPOSIT = 1_000e6;
    uint256 constant BUDGET = DEPOSIT - (DEPOSIT * FEE) / 10_000; // 975e6
    uint256 constant MIN_STAKE = 10e6;
    /// Printed by web/scripts/answers-digest.mjs: chain 43113, contract DIGEST_POOL, pool 7, root keccak("root").
    bytes32 constant ANSWERS_DIGEST_FIXTURE = 0xcd960d630205bd1a59fa6da6812719580e2c5b02a3668947e904900304557824;
    address constant DIGEST_POOL = 0x000000000000000000000000000000000000CA1b;
    uint64 constant WINDOW = 120;
    uint64 endTime;
    uint256 pid;

    // N check tasks: task i has gold A (1) when i is even and B (2) when odd, each leaf with its own salt.
    uint256 constant N = 16;
    bytes32[] goldLeaves;
    bytes32 honeypotRoot;

    function setUp() public {
        (bob, bobKey) = makeAddrAndKey("bob");
        for (uint256 i; i < N; i++) {
            goldLeaves.push(_gold(_task(i), _goldOf(i), _salt(i)));
        }
        honeypotRoot = _root(goldLeaves);
        usdc = new MockUSDC();
        pool = new KalibraPool(IERC20(address(usdc)), admin, operator, treasury, FEE);
        endTime = uint64(block.timestamp + 1 days);

        usdc.mint(company, 10_000e6);
        usdc.mint(alice, 100e6);
        usdc.mint(bob, 100e6);
        usdc.mint(mallory, 100e6);
        for (uint256 i; i < 4; i++) {
            address a = [company, alice, bob, mallory][i];
            vm.prank(a);
            usdc.approve(address(pool), type(uint256).max);
        }

        vm.prank(company);
        pid = pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, honeypotRoot, "ipfs://meta");

        vm.prank(alice);
        pool.stake(pid, MIN_STAKE);
        vm.prank(bob);
        pool.stake(pid, MIN_STAKE);
    }

    // ---------------- merkle helpers (2-leaf tree, OZ sorted-pair hashing) ----------------

    function _hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    function _gold(bytes32 task, uint8 choice, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(task, choice, salt))));
    }

    function _ans(bytes32 task, uint8 choice) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(task, choice))));
    }

    function _task(uint256 i) internal pure returns (bytes32) {
        return keccak256(abi.encode("task", i));
    }

    function _salt(uint256 i) internal pure returns (bytes32) {
        return keccak256(abi.encode("salt", i));
    }

    function _goldOf(uint256 i) internal pure returns (uint8) {
        return i % 2 == 0 ? 1 : 2;
    }

    function _up(bytes32[] memory level) internal pure returns (bytes32[] memory next) {
        next = new bytes32[](level.length / 2);
        for (uint256 i; i < next.length; i++) {
            next[i] = _hashPair(level[2 * i], level[2 * i + 1]);
        }
    }

    /// Root of a power-of-two list of leaves with sorted-pair hashing, as MerkleProof expects.
    function _root(bytes32[] memory leaves) internal pure returns (bytes32) {
        bytes32[] memory level = leaves;
        while (level.length > 1) level = _up(level);
        return level[0];
    }

    function _proofOf(bytes32[] memory leaves, uint256 idx) internal pure returns (bytes32[] memory proof) {
        uint256 depth;
        for (uint256 n = leaves.length; n > 1; n /= 2) {
            depth++;
        }
        proof = new bytes32[](depth);
        bytes32[] memory level = leaves;
        for (uint256 d; d < depth; d++) {
            proof[d] = level[idx ^ 1];
            level = _up(level);
            idx /= 2;
        }
    }

    /// An expert (signing with `key`) answered every check task in one signed batch; `wrong[i]` flips task i.
    /// Returns the proofs for the tasks in `which`, checked against the pool `poolId`.
    function _proofs(uint256 key, uint256 poolId, bool[N] memory wrong, uint256[] memory which)
        internal
        view
        returns (KalibraPool.HoneypotProof[] memory hs)
    {
        bytes32[] memory ansLeaves = new bytes32[](N);
        uint8[N] memory choice;
        for (uint256 i; i < N; i++) {
            choice[i] = wrong[i] ? 3 - _goldOf(i) : _goldOf(i);
            ansLeaves[i] = _ans(_task(i), choice[i]);
        }
        bytes32 answersRoot = _root(ansLeaves);
        (uint8 v, bytes32 r, bytes32 sg) = vm.sign(key, pool.answersDigest(poolId, answersRoot, 1_796_400_000_000));
        hs = new KalibraPool.HoneypotProof[](which.length);
        for (uint256 j; j < which.length; j++) {
            uint256 i = which[j];
            hs[j].taskKey = _task(i);
            hs[j].goldChoice = _goldOf(i);
            hs[j].goldSalt = _salt(i);
            hs[j].goldProof = _proofOf(goldLeaves, i);
            hs[j].answersRoot = answersRoot;
            hs[j].signedAt = 1_796_400_000_000;
            hs[j].signature = abi.encodePacked(r, sg, v);
            hs[j].expertChoice = choice[i];
            hs[j].answerProof = _proofOf(ansLeaves, i);
        }
    }

    function _ids(uint256 a) internal pure returns (uint256[] memory r) {
        r = new uint256[](1);
        r[0] = a;
    }

    function _ids(uint256 a, uint256 b, uint256 c) internal pure returns (uint256[] memory r) {
        r = new uint256[](3);
        (r[0], r[1], r[2]) = (a, b, c);
    }

    /// bob got tasks 0 and 1 wrong; tasks 0, 1 and 2 are recorded, then the defense window passes.
    function _bobFailsChecks() internal returns (bool[N] memory wrong) {
        wrong[0] = true;
        wrong[1] = true;
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(0, 1, 2)));
        vm.warp(block.timestamp + WINDOW);
    }

    function _tree(uint256 aliceAmt, uint256 bobAmt)
        internal
        view
        returns (bytes32 root, bytes32[] memory aliceProof, bytes32[] memory bobProof)
    {
        bytes32 la = pool.leafOf(pid, alice, aliceAmt);
        bytes32 lb = pool.leafOf(pid, bob, bobAmt);
        root = _hashPair(la, lb);
        aliceProof = new bytes32[](1);
        aliceProof[0] = lb;
        bobProof = new bytes32[](1);
        bobProof[0] = la;
    }

    function _postAndFinalize(uint256 aliceAmt, uint256 bobAmt)
        internal
        returns (bytes32[] memory ap, bytes32[] memory bp)
    {
        bytes32 root;
        (root, ap, bp) = _tree(aliceAmt, bobAmt);
        vm.prank(operator);
        pool.postRoot(pid, root, aliceAmt + bobAmt);
        vm.warp(block.timestamp + WINDOW);
    }

    // ---------------- create / fee ----------------

    function test_createPool_locksDepositAndTakesFee() public view {
        KalibraPool.Pool memory p = pool.getPool(pid);
        assertEq(p.company, company);
        assertEq(p.budget, BUDGET);
        assertEq(usdc.balanceOf(treasury), DEPOSIT - BUDGET);
        assertEq(usdc.balanceOf(address(pool)), BUDGET + 2 * MIN_STAKE);
    }

    function test_createPool_revertsOnBadParams() public {
        vm.startPrank(company);
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(0, MIN_STAKE, endTime, WINDOW, honeypotRoot, "");
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, MIN_STAKE, uint64(block.timestamp), WINDOW, honeypotRoot, "");
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, MIN_STAKE, endTime, 1, honeypotRoot, "");
        // no stake requirement: slashing would cost nothing
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, 0, endTime, WINDOW, honeypotRoot, "");
        // no honeypot commitment: nothing to slash against
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, bytes32(0), "");
        vm.stopPrank();
    }

    function test_createPool_revertsWithoutAllowance() public {
        address poor = makeAddr("poor");
        usdc.mint(poor, DEPOSIT);
        vm.prank(poor);
        vm.expectRevert();
        pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, honeypotRoot, "");
    }

    // ---------------- top up ----------------

    function test_topUp_addsToBudgetWithoutFee() public {
        vm.prank(alice);
        pool.topUp(pid, 5e6);
        assertEq(pool.getPool(pid).budget, BUDGET + 5e6);
        assertEq(usdc.balanceOf(address(pool)), BUDGET + 5e6 + 2 * MIN_STAKE);
    }

    function test_topUp_revertsOnZeroUnknownOrClosed() public {
        vm.startPrank(company);
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.topUp(pid, 0);
        vm.expectRevert(KalibraPool.UnknownPool.selector);
        pool.topUp(999, 1e6);
        vm.warp(uint256(endTime) + WINDOW);
        pool.closePool(pid);
        vm.expectRevert(KalibraPool.PoolIsClosed.selector);
        pool.topUp(pid, 1e6);
        vm.stopPrank();
    }

    // ---------------- stake ----------------

    function test_stake_belowMinimumReverts() public {
        vm.prank(mallory);
        vm.expectRevert(KalibraPool.StakeTooLow.selector);
        pool.stake(pid, MIN_STAKE - 1);
    }

    function test_stake_afterEndReverts() public {
        vm.warp(endTime);
        vm.prank(mallory);
        vm.expectRevert(KalibraPool.PoolEnded.selector);
        pool.stake(pid, MIN_STAKE);
    }

    function test_withdrawStake_onlyAfterEndAndWindow() public {
        vm.prank(alice);
        vm.expectRevert(KalibraPool.PoolNotEnded.selector);
        pool.withdrawStake(pid);

        vm.warp(endTime + WINDOW);
        uint256 before = usdc.balanceOf(alice);
        vm.prank(alice);
        pool.withdrawStake(pid);
        assertEq(usdc.balanceOf(alice), before + MIN_STAKE);

        vm.prank(alice);
        vm.expectRevert(KalibraPool.NothingToWithdraw.selector);
        pool.withdrawStake(pid);
    }

    // ---------------- root + claim ----------------

    function test_claim_happyPath() public {
        (bytes32[] memory ap, bytes32[] memory bp) = _postAndFinalize(30e6, 20e6);

        uint256 a0 = usdc.balanceOf(alice);
        vm.prank(alice);
        pool.claim(pid, 30e6, ap);
        assertEq(usdc.balanceOf(alice), a0 + 30e6);

        uint256 b0 = usdc.balanceOf(bob);
        vm.prank(bob);
        pool.claim(pid, 20e6, bp);
        assertEq(usdc.balanceOf(bob), b0 + 20e6);

        assertEq(pool.getPool(pid).claimed, 50e6);
    }

    function test_claim_twiceReverts() public {
        (bytes32[] memory ap,) = _postAndFinalize(30e6, 20e6);
        vm.startPrank(alice);
        pool.claim(pid, 30e6, ap);
        vm.expectRevert(KalibraPool.NothingToClaim.selector);
        pool.claim(pid, 30e6, ap);
        vm.stopPrank();
    }

    function test_claim_cumulativePaysOnlyDelta() public {
        (bytes32[] memory ap,) = _postAndFinalize(30e6, 20e6);
        vm.prank(alice);
        pool.claim(pid, 30e6, ap);

        (bytes32[] memory ap2,) = _postAndFinalize(45e6, 20e6);
        uint256 a0 = usdc.balanceOf(alice);
        vm.prank(alice);
        pool.claim(pid, 45e6, ap2);
        assertEq(usdc.balanceOf(alice), a0 + 15e6);
        assertEq(pool.claimedOf(pid, alice), 45e6);
    }

    function test_claim_wrongAmountOrProofReverts() public {
        (bytes32[] memory ap, bytes32[] memory bp) = _postAndFinalize(30e6, 20e6);
        vm.startPrank(alice);
        vm.expectRevert(KalibraPool.InvalidProof.selector);
        pool.claim(pid, 31e6, ap);
        vm.expectRevert(KalibraPool.InvalidProof.selector);
        pool.claim(pid, 30e6, bp);
        vm.stopPrank();

        // mallory cannot use alice's leaf
        vm.prank(mallory);
        vm.expectRevert(KalibraPool.InvalidProof.selector);
        pool.claim(pid, 30e6, ap);
    }

    function test_claim_duringChallengeWindowReverts() public {
        (bytes32 root, bytes32[] memory ap,) = _tree(30e6, 20e6);
        vm.prank(operator);
        pool.postRoot(pid, root, 50e6);

        vm.warp(block.timestamp + WINDOW - 1);
        vm.prank(alice);
        vm.expectRevert(KalibraPool.InvalidProof.selector); // no final root yet
        pool.claim(pid, 30e6, ap);

        vm.warp(block.timestamp + 1);
        vm.prank(alice);
        pool.claim(pid, 30e6, ap);
    }

    function test_postRoot_onlyOperator() public {
        (bytes32 root,,) = _tree(30e6, 20e6);
        bytes32 role = pool.OPERATOR_ROLE();
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, mallory, role));
        pool.postRoot(pid, root, 50e6);
    }

    function test_postRoot_totalAboveBudgetReverts() public {
        vm.prank(operator);
        vm.expectRevert(KalibraPool.RootTotalTooHigh.selector);
        pool.postRoot(pid, keccak256("r"), BUDGET + 1);
    }

    function test_postRoot_totalCannotDecrease() public {
        _postAndFinalize(30e6, 20e6);
        vm.prank(operator);
        vm.expectRevert(KalibraPool.RootTotalDecreased.selector);
        pool.postRoot(pid, keccak256("r"), 49e6);
    }

    // ---------------- veto ----------------

    function test_veto_companyCanRejectWithinWindow() public {
        _postAndFinalize(30e6, 20e6); // root A final
        bytes32 rootA = pool.getPool(pid).root;

        (bytes32 rootB, bytes32[] memory apB,) = _tree(900e6, 20e6);
        vm.prank(operator);
        pool.postRoot(pid, rootB, 920e6);

        vm.prank(company);
        pool.vetoRoot(pid);

        vm.warp(block.timestamp + WINDOW);
        assertEq(pool.getPool(pid).root, rootA, "falls back to last final root");
        vm.prank(alice);
        vm.expectRevert(KalibraPool.InvalidProof.selector);
        pool.claim(pid, 900e6, apB);
    }

    function test_veto_onlyCompany() public {
        vm.prank(operator);
        pool.postRoot(pid, keccak256("r"), 1);
        vm.prank(mallory);
        vm.expectRevert(KalibraPool.NotCompany.selector);
        pool.vetoRoot(pid);
    }

    function test_veto_afterWindowReverts() public {
        vm.prank(operator);
        pool.postRoot(pid, keccak256("r"), 1);
        vm.warp(block.timestamp + WINDOW);
        vm.prank(company);
        vm.expectRevert(KalibraPool.ChallengeWindowOver.selector);
        pool.vetoRoot(pid);
    }

    function test_veto_limitedAndExtendsDeadline() public {
        (bytes32 root,,) = _tree(30e6, 20e6);
        // Company vetoes at the last moment, twice.
        for (uint256 i; i < 2; i++) {
            vm.warp(endTime + WINDOW - 1);
            if (i == 1) vm.warp(pool.getPool(pid).closesAt - WINDOW - 1);
            vm.prank(operator);
            pool.postRoot(pid, root, 50e6);
            vm.prank(company);
            pool.vetoRoot(pid);
            // The operator still has a full window to repost, and the reposted root its own window.
            assertEq(pool.getPool(pid).closesAt, uint64(block.timestamp) + 2 * WINDOW);
        }
        vm.prank(company);
        vm.expectRevert(KalibraPool.PoolNotEnded.selector);
        pool.closePool(pid);

        // Third root cannot be vetoed: experts get paid.
        vm.warp(block.timestamp + WINDOW - 1);
        vm.prank(operator);
        pool.postRoot(pid, root, 50e6);
        vm.prank(company);
        vm.expectRevert(KalibraPool.VetoLimitReached.selector);
        pool.vetoRoot(pid);

        vm.warp(pool.getPool(pid).closesAt);
        uint256 c0 = usdc.balanceOf(company);
        vm.prank(company);
        pool.closePool(pid);
        assertEq(pool.getPool(pid).root, root);
        assertEq(usdc.balanceOf(company), c0 + BUDGET - 50e6, "vetoes never return assigned earnings");
    }

    function test_veto_withoutPendingReverts() public {
        vm.prank(company);
        vm.expectRevert(KalibraPool.NoPendingRoot.selector);
        pool.vetoRoot(pid);
    }

    // ---------------- check answers and slash ----------------

    function test_recordChecks_byAnyoneCountsRightAndWrong() public {
        bool[N] memory wrong;
        wrong[0] = true;
        vm.prank(mallory);
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(0, 1, 2)));
        (uint32 right, uint32 bad,,) = pool.tallyOf(pid, bob);
        assertEq(right, 2);
        assertEq(bad, 1);
        assertEq(pool.checkOf(pid, bob, _task(0)), 2);
        assertEq(pool.checkOf(pid, bob, _task(1)), 1);

        KalibraPool.HoneypotProof[] memory again = _proofs(bobKey, pid, wrong, _ids(1));
        vm.expectRevert(KalibraPool.AlreadyRecorded.selector);
        pool.recordChecks(pid, bob, again);
    }

    function test_recordChecks_needsTheExpertsOwnSignature() public {
        bool[N] memory wrong;
        (, uint256 otherKey) = makeAddrAndKey("other");
        KalibraPool.HoneypotProof[] memory forged = _proofs(otherKey, pid, wrong, _ids(0));
        vm.expectRevert(KalibraPool.BadAnswerSignature.selector);
        pool.recordChecks(pid, bob, forged);

        // A signature for another pool does not count either.
        vm.prank(company);
        uint256 other = pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, honeypotRoot, "");
        KalibraPool.HoneypotProof[] memory hs = _proofs(bobKey, pid, wrong, _ids(0));
        vm.expectRevert(KalibraPool.BadAnswerSignature.selector);
        pool.recordChecks(other, bob, hs);

        // Nor does one made for the same pool id on another deployment of the contract.
        KalibraPool twin = new KalibraPool(IERC20(address(usdc)), admin, operator, treasury, FEE);
        vm.startPrank(company);
        usdc.approve(address(twin), type(uint256).max);
        twin.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, honeypotRoot, "");
        vm.stopPrank();
        vm.expectRevert(KalibraPool.BadAnswerSignature.selector);
        twin.recordChecks(pid, bob, hs);
    }

    function test_recordChecks_badProofsRevert() public {
        bool[N] memory wrong;
        KalibraPool.HoneypotProof[] memory hs = _proofs(bobKey, pid, wrong, _ids(0));
        hs[0].goldChoice = 2; // claim the gold was B: not what the company committed
        vm.expectRevert(KalibraPool.BadHoneypotProof.selector);
        pool.recordChecks(pid, bob, hs);

        hs = _proofs(bobKey, pid, wrong, _ids(0));
        hs[0].expertChoice = 2; // claim bob answered B: not in his signed batch
        vm.expectRevert(KalibraPool.BadAnswerProof.selector);
        pool.recordChecks(pid, bob, hs);
    }

    function test_slash_singleWrongAnswerNeverCostsStake() public {
        bool[N] memory wrong;
        wrong[0] = true;
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(0, 1, 2))); // 1 of 3 wrong: 67%
        vm.warp(block.timestamp + WINDOW);
        vm.expectRevert(KalibraPool.SlashRuleNotMet.selector);
        pool.slash(pid, bob);
    }

    function test_slash_followsTheRuleAfterTheDefenseWindow() public {
        bool[N] memory wrong;
        wrong[0] = true;
        wrong[1] = true;
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(0)));
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(1)));
        vm.expectRevert(KalibraPool.SlashRuleNotMet.selector); // only 2 recorded
        pool.slash(pid, bob);

        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(2)));
        vm.expectRevert(KalibraPool.DefenseWindowOpen.selector);
        pool.slash(pid, bob);

        vm.warp(block.timestamp + WINDOW);
        vm.prank(mallory);
        pool.slash(pid, bob);
        assertEq(pool.stakeOf(pid, bob), 0);
        KalibraPool.Pool memory p = pool.getPool(pid);
        assertEq(p.slashed, MIN_STAKE, "slashed stake goes to the slashed pot");
        assertEq(p.budget, BUDGET, "not to the company's budget");

        vm.warp(endTime + WINDOW);
        vm.prank(bob);
        vm.expectRevert(KalibraPool.NothingToWithdraw.selector);
        pool.withdrawStake(pid);
    }

    /// A company that records only the wrong answers cannot slash: the right ones are recorded within the window.
    function test_slash_cherryPickedWrongAnswersAreOutweighed() public {
        bool[N] memory wrong;
        wrong[0] = true;
        wrong[1] = true; // 2 of 16 wrong: 87.5%
        vm.prank(company);
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(0, 1, 2)));

        uint256[] memory rest = new uint256[](N - 3);
        for (uint256 i; i < rest.length; i++) {
            rest[i] = i + 3;
        }
        vm.prank(operator);
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, rest));

        vm.warp(block.timestamp + WINDOW);
        vm.expectRevert(KalibraPool.SlashRuleNotMet.selector);
        pool.slash(pid, bob);
    }

    function test_slash_eachTimeNeedsANewWrongAnswerAndCostsAtMostMinStake() public {
        vm.prank(bob);
        pool.stake(pid, 50e6);
        bool[N] memory wrong = _bobFailsChecks();
        pool.slash(pid, bob);
        assertEq(pool.stakeOf(pid, bob), 50e6, "one slash costs minStake");
        vm.expectRevert(KalibraPool.SlashRuleNotMet.selector);
        pool.slash(pid, bob);

        wrong[3] = true;
        pool.recordChecks(pid, bob, _proofs(bobKey, pid, wrong, _ids(3)));
        vm.expectRevert(KalibraPool.DefenseWindowOpen.selector);
        pool.slash(pid, bob);
        vm.warp(block.timestamp + WINDOW);
        pool.slash(pid, bob);
        assertEq(pool.stakeOf(pid, bob), 40e6);
    }

    function test_slash_afterStakesUnlockReverts() public {
        _bobFailsChecks();
        vm.warp(endTime + WINDOW);
        vm.expectRevert(KalibraPool.PoolEnded.selector);
        pool.slash(pid, bob);
        bool[N] memory wrong;
        KalibraPool.HoneypotProof[] memory hs = _proofs(bobKey, pid, wrong, _ids(5));
        vm.expectRevert(KalibraPool.PoolEnded.selector);
        pool.recordChecks(pid, bob, hs);
    }

    /// The digest must match what viem's signMessage hashes for the string web/src/lib/signing.ts builds.
    /// Expected value printed by web/scripts/answers-digest.mjs for the same inputs.
    function test_answersDigest_matchesWebClient() public {
        vm.chainId(43113);
        deployCodeTo(
            "KalibraPool.sol:KalibraPool", abi.encode(address(usdc), admin, operator, treasury, FEE), DIGEST_POOL
        );
        assertEq(
            KalibraPool(DIGEST_POOL).answersDigest(7, keccak256("root"), 1_796_400_000_000), ANSWERS_DIGEST_FIXTURE
        );
    }

    // ---------------- close ----------------

    function test_closePool_refundsUnassignedBudgetOnly() public {
        (bytes32[] memory ap, bytes32[] memory bp) = _postAndFinalize(30e6, 20e6);

        vm.prank(company);
        vm.expectRevert(KalibraPool.PoolNotEnded.selector);
        pool.closePool(pid);

        vm.warp(endTime + WINDOW);
        uint256 c0 = usdc.balanceOf(company);
        vm.prank(company);
        pool.closePool(pid);
        assertEq(usdc.balanceOf(company), c0 + BUDGET - 50e6);

        // experts can still claim what the final root assigned
        vm.prank(alice);
        pool.claim(pid, 30e6, ap);
        vm.prank(bob);
        pool.claim(pid, 20e6, bp);

        vm.prank(company);
        vm.expectRevert(KalibraPool.PoolIsClosed.selector);
        pool.closePool(pid);
    }

    function test_closePool_sendsUnusedSlashedStakeToTreasuryNotCompany() public {
        _bobFailsChecks();
        pool.slash(pid, bob);
        _postAndFinalize(30e6, 20e6);
        vm.warp(endTime + WINDOW);
        uint256 c0 = usdc.balanceOf(company);
        uint256 t0 = usdc.balanceOf(treasury);
        vm.prank(company);
        pool.closePool(pid);
        assertEq(usdc.balanceOf(company), c0 + BUDGET - 50e6, "company gets only its own unused budget");
        assertEq(usdc.balanceOf(treasury), t0 + MIN_STAKE, "slashed stake goes to the treasury");
    }

    function test_postRoot_canPayExpertsFromTheSlashedPot() public {
        _bobFailsChecks();
        pool.slash(pid, bob);
        (bytes32 root,,) = _tree(BUDGET, MIN_STAKE + 1);
        vm.prank(operator);
        vm.expectRevert(KalibraPool.RootTotalTooHigh.selector);
        pool.postRoot(pid, root, BUDGET + MIN_STAKE + 1);
        (, bytes32[] memory bp) = _postAndFinalize(BUDGET, MIN_STAKE);
        vm.prank(bob);
        pool.claim(pid, MIN_STAKE, bp);

        vm.warp(endTime + WINDOW);
        uint256 c0 = usdc.balanceOf(company);
        uint256 t0 = usdc.balanceOf(treasury);
        vm.prank(company);
        pool.closePool(pid);
        assertEq(usdc.balanceOf(company), c0, "the whole budget went to experts");
        assertEq(usdc.balanceOf(treasury), t0, "and so did the slashed pot");
    }

    function test_closePool_waitsForLatePendingRoot() public {
        vm.warp(endTime + WINDOW - 1);
        (bytes32 root,,) = _tree(30e6, 20e6);
        vm.prank(operator);
        pool.postRoot(pid, root, 50e6);

        vm.warp(endTime + WINDOW);
        vm.prank(company);
        vm.expectRevert(KalibraPool.PoolNotEnded.selector);
        pool.closePool(pid);

        vm.warp(endTime + 2 * WINDOW);
        vm.prank(company);
        pool.closePool(pid);
        assertEq(pool.getPool(pid).root, root);
    }

    function test_postRoot_afterCloseReverts() public {
        vm.warp(endTime + WINDOW);
        vm.prank(company);
        pool.closePool(pid);
        vm.prank(operator);
        vm.expectRevert(KalibraPool.PoolIsClosed.selector);
        pool.postRoot(pid, keccak256("r"), 1);
    }

    // ---------------- admin ----------------

    function test_setFee_onlyAdminAndCapped() public {
        vm.prank(mallory);
        vm.expectRevert();
        pool.setFee(treasury, 100);

        vm.startPrank(admin);
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.setFee(treasury, 1_001);
        pool.setFee(treasury, 100);
        vm.stopPrank();
        assertEq(pool.feeBps(), 100);
    }

    function test_unknownPoolReverts() public {
        vm.expectRevert(KalibraPool.UnknownPool.selector);
        pool.getPool(999);
        vm.prank(alice);
        vm.expectRevert(KalibraPool.UnknownPool.selector);
        pool.stake(999, MIN_STAKE);
    }

    // ---------------- fuzz ----------------

    /// Total paid out never exceeds the root total, and the pool always holds enough for stakes + unclaimed.
    function testFuzz_solvency(uint96 a1, uint96 b1, uint96 a2Extra, bool slashBob) public {
        a1 = uint96(bound(a1, 1, 400e6));
        b1 = uint96(bound(b1, 1, 400e6));
        a2Extra = uint96(bound(a2Extra, 0, 100e6));

        if (slashBob) {
            _bobFailsChecks();
            pool.slash(pid, bob);
        }

        (bytes32[] memory ap,) = _postAndFinalize(a1, b1);
        vm.prank(alice);
        pool.claim(pid, a1, ap);

        (bytes32[] memory ap2, bytes32[] memory bp) = _postAndFinalize(uint256(a1) + a2Extra, b1);
        if (a2Extra > 0) {
            vm.prank(alice);
            pool.claim(pid, uint256(a1) + a2Extra, ap2);
        }
        vm.prank(bob);
        pool.claim(pid, b1, bp);

        KalibraPool.Pool memory p = pool.getPool(pid);
        assertLe(p.claimed, p.rootTotal);
        assertEq(usdc.balanceOf(address(pool)), p.budget + p.slashed - p.claimed + p.totalStaked);
    }

    function testFuzz_cannotClaimForOthers(address attacker, uint256 amount) public {
        vm.assume(attacker != alice && attacker != bob);
        (bytes32[] memory ap,) = _postAndFinalize(30e6, 20e6);
        vm.prank(attacker);
        vm.expectRevert();
        pool.claim(pid, amount, ap);
    }
}
