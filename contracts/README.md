# contracts/

Foundry project for Kalibra.

- `src/KalibraPool.sol`: USDC escrow per pool, expert stakes, cumulative Merkle claims with a company veto window, operator slashing.
- `src/MockUSDC.sol`: 6-decimal test token used by the tests.
- `script/Deploy.s.sol`: Fuji deploy (`PRIVATE_KEY`, `USDC_ADDRESS`, optional `OPERATOR_ADDRESS`, `TREASURY_ADDRESS`, `FEE_BPS`).

```sh
forge test -vvv
forge script script/Deploy.s.sol --rpc-url fuji --broadcast --verify
```

After deploying, add the contract to `hackathon.json` → `deployments` and to README section 3.
