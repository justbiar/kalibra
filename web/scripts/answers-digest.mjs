// Prints the EIP-191 digest of a submit-answers message for fixed inputs.
// contracts/test/KalibraPool.t.sol checks KalibraPool.answersDigest against this value,
// so the contract and the web client hash the same string.
import { hashMessage, keccak256, toHex } from "viem";
const root = keccak256(toHex("root"));
const payload = keccak256(toHex(`{"answersRoot":"${root}"}`));
const message = [
  "Kalibra",
  "chain: 43113",
  "contract: 0x000000000000000000000000000000000000ca1b",
  "action: submit-answers",
  "pool: 7",
  `payload: ${payload}`,
  "time: 1796400000000",
].join("\n");
console.log(hashMessage(message));
