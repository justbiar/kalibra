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
    bytes32 constant ANSWERS_DIGEST_FIXTURE = 0x99da68528c13fc32a01e2754bdd978840c15781c89902bfc23f6ea66bae045f7;
    uint64 constant WINDOW = 120;
    uint64 endTime;
    uint256 pid;

    // Honeypots: task "t1" gold A (1), task "t2" gold B (2), each leaf with its own salt.
    bytes32 constant T1 = keccak256("t1");
    bytes32 constant T2 = keccak256("t2");
    bytes32 constant S1 = keccak256("salt1");
    bytes32 constant S2 = keccak256("salt2");
    bytes32 honeypotRoot;

    function setUp() public {
        (bob, bobKey) = makeAddrAndKey("bob");
        honeypotRoot = _hashPair(_gold(T1, 1, S1), _gold(T2, 2, S2));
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

    /// Proof that `who` (signing with `key`) answered t1 with `c1` and t2 with `c2`, checked against gold t1.
    function _proof(uint256 key, uint8 c1, uint8 c2) internal view returns (KalibraPool.HoneypotProof memory h) {
        bytes32 a1 = _ans(T1, c1);
        bytes32 a2 = _ans(T2, c2);
        h.taskKey = T1;
        h.goldChoice = 1;
        h.goldSalt = S1;
        h.goldProof = new bytes32[](1);
        h.goldProof[0] = _gold(T2, 2, S2);
        h.answersRoot = _hashPair(a1, a2);
        h.signedAt = 1_796_400_000_000;
        (uint8 v, bytes32 r, bytes32 sg) = vm.sign(key, pool.answersDigest(pid, h.answersRoot, h.signedAt));
        h.signature = abi.encodePacked(r, sg, v);
        h.expertChoice = c1;
        h.answerProof = new bytes32[](1);
        h.answerProof[0] = a2;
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

    // ---------------- slash ----------------

    function test_slash_byProofMovesStakeToBudget() public {
        // bob answered t1 with B, gold is A. Anyone can submit the proof.
        KalibraPool.HoneypotProof memory h = _proof(bobKey, 2, 2);
        vm.prank(mallory);
        pool.slash(pid, bob, h);
        assertEq(pool.stakeOf(pid, bob), 0);
        assertEq(pool.getPool(pid).budget, BUDGET + MIN_STAKE);
        assertTrue(pool.slashedFor(pid, bob, T1));

        vm.warp(endTime + WINDOW);
        vm.prank(bob);
        vm.expectRevert(KalibraPool.NothingToWithdraw.selector);
        pool.withdrawStake(pid);
    }

    function test_slash_correctAnswerReverts() public {
        KalibraPool.HoneypotProof memory h = _proof(bobKey, 1, 2);
        vm.expectRevert(KalibraPool.AnswerWasCorrect.selector);
        pool.slash(pid, bob, h);
    }

    function test_slash_needsTheExpertsOwnSignature() public {
        (, uint256 otherKey) = makeAddrAndKey("other");
        KalibraPool.HoneypotProof memory h = _proof(otherKey, 2, 2);
        vm.expectRevert(KalibraPool.BadAnswerSignature.selector);
        pool.slash(pid, bob, h);

        // A signature for another pool does not count either.
        h = _proof(bobKey, 2, 2);
        vm.prank(company);
        uint256 other = pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, honeypotRoot, "");
        vm.prank(bob);
        pool.stake(other, MIN_STAKE);
        vm.expectRevert(KalibraPool.BadAnswerSignature.selector);
        pool.slash(other, bob, h);
    }

    function test_slash_badProofsRevert() public {
        KalibraPool.HoneypotProof memory h = _proof(bobKey, 2, 2);
        h.goldChoice = 2; // claim the gold was B: not what the company committed
        vm.expectRevert(KalibraPool.BadHoneypotProof.selector);
        pool.slash(pid, bob, h);

        h = _proof(bobKey, 2, 2);
        h.expertChoice = 1; // claim bob answered A: not in his signed batch
        vm.expectRevert(KalibraPool.BadAnswerProof.selector);
        pool.slash(pid, bob, h);
    }

    function test_slash_oncePerHoneypotAndBoundedByMinStake() public {
        vm.prank(bob);
        pool.stake(pid, 50e6);
        KalibraPool.HoneypotProof memory h = _proof(bobKey, 2, 2);
        pool.slash(pid, bob, h);
        assertEq(pool.stakeOf(pid, bob), 50e6, "one honeypot costs minStake");
        vm.expectRevert(KalibraPool.AlreadySlashed.selector);
        pool.slash(pid, bob, h);
    }

    function test_slash_afterStakesUnlockReverts() public {
        KalibraPool.HoneypotProof memory h = _proof(bobKey, 2, 2);
        vm.warp(endTime + WINDOW);
        vm.expectRevert(KalibraPool.PoolEnded.selector);
        pool.slash(pid, bob, h);
    }

    /// The digest must match what viem's signMessage hashes for the string web/src/lib/signing.ts builds.
    /// Expected value printed by web/scripts/answers-digest.mjs for the same inputs.
    function test_answersDigest_matchesWebClient() public view {
        assertEq(pool.answersDigest(7, keccak256("root"), 1_796_400_000_000), ANSWERS_DIGEST_FIXTURE);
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

        if (slashBob) pool.slash(pid, bob, _proof(bobKey, 2, 2));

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
        assertEq(usdc.balanceOf(address(pool)), p.budget - p.claimed + p.totalStaked);
    }

    function testFuzz_cannotClaimForOthers(address attacker, uint256 amount) public {
        vm.assume(attacker != alice && attacker != bob);
        (bytes32[] memory ap,) = _postAndFinalize(30e6, 20e6);
        vm.prank(attacker);
        vm.expectRevert();
        pool.claim(pid, amount, ap);
    }
}
