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
    address bob = makeAddr("bob");
    address mallory = makeAddr("mallory");

    uint16 constant FEE = 250; // 2.5%
    uint256 constant DEPOSIT = 1_000e6;
    uint256 constant BUDGET = DEPOSIT - (DEPOSIT * FEE) / 10_000; // 975e6
    uint256 constant MIN_STAKE = 10e6;
    uint64 constant WINDOW = 120;
    uint64 endTime;
    uint256 pid;

    function setUp() public {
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
        pid = pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, keccak256("honeypots"), "ipfs://meta");

        vm.prank(alice);
        pool.stake(pid, MIN_STAKE);
        vm.prank(bob);
        pool.stake(pid, MIN_STAKE);
    }

    // ---------------- merkle helpers (2-leaf tree, OZ sorted-pair hashing) ----------------

    function _hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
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
        pool.createPool(0, MIN_STAKE, endTime, WINDOW, bytes32(0), "");
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, MIN_STAKE, uint64(block.timestamp), WINDOW, bytes32(0), "");
        vm.expectRevert(KalibraPool.InvalidParams.selector);
        pool.createPool(DEPOSIT, MIN_STAKE, endTime, 1, bytes32(0), "");
        vm.stopPrank();
    }

    function test_createPool_revertsWithoutAllowance() public {
        address poor = makeAddr("poor");
        usdc.mint(poor, DEPOSIT);
        vm.prank(poor);
        vm.expectRevert();
        pool.createPool(DEPOSIT, MIN_STAKE, endTime, WINDOW, bytes32(0), "");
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

    function test_veto_withoutPendingReverts() public {
        vm.prank(company);
        vm.expectRevert(KalibraPool.NoPendingRoot.selector);
        pool.vetoRoot(pid);
    }

    // ---------------- slash ----------------

    function test_slash_movesStakeToBudget() public {
        vm.prank(operator);
        pool.slash(pid, bob, MIN_STAKE, "honeypot");
        assertEq(pool.stakeOf(pid, bob), 0);
        assertEq(pool.getPool(pid).budget, BUDGET + MIN_STAKE);

        vm.warp(endTime + WINDOW);
        vm.prank(bob);
        vm.expectRevert(KalibraPool.NothingToWithdraw.selector);
        pool.withdrawStake(pid);
    }

    function test_slash_onlyOperatorAndBounded() public {
        vm.prank(mallory);
        vm.expectRevert();
        pool.slash(pid, bob, 1, "x");

        vm.prank(operator);
        vm.expectRevert(KalibraPool.SlashTooHigh.selector);
        pool.slash(pid, bob, MIN_STAKE + 1, "x");
    }

    function test_slash_afterStakesUnlockReverts() public {
        vm.warp(endTime + WINDOW);
        vm.prank(operator);
        vm.expectRevert(KalibraPool.PoolEnded.selector);
        pool.slash(pid, bob, 1, "x");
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
    function testFuzz_solvency(uint96 a1, uint96 b1, uint96 a2Extra, uint96 slashAmt) public {
        a1 = uint96(bound(a1, 1, 400e6));
        b1 = uint96(bound(b1, 1, 400e6));
        a2Extra = uint96(bound(a2Extra, 0, 100e6));
        slashAmt = uint96(bound(slashAmt, 0, MIN_STAKE));

        if (slashAmt > 0) {
            vm.prank(operator);
            pool.slash(pid, bob, slashAmt, "fuzz");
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
