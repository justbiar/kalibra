# Kalibra

**A decentralized RLHF (reinforcement learning from human feedback: experts rate AI answers to train the model) and AI data-labeling market on Avalanche: companies lock USDC for a labeling project, domain experts stake to join, and payouts are claimed onchain against a Merkle root the company can veto.**

---

## 1. At a glance

| | |
|---|---|
| **Event** | DeFi Hackathon · 4Vision × Team1 Türkiye · 2–5 Dec 2026 · Arkhaus İstanbul |
| **Challenge / track** | Payments & Stablecoins |
| **Short description** | Experts who label data for AI labs (on Scale, Outlier, Mercor and similar) get paid late and opaquely, and lose accounts without explanation; the labs fight bots and low-effort answers. Kalibra puts each project's budget in a USDC escrow on Avalanche, makes experts stake to join and slashes them when they fail hidden check tasks, and pays out through cumulative Merkle claims with a company veto window. The contract guarantees the budget stays locked and the company can delay a payout only twice, quality is backed by stake that is slashed only with an onchain proof, and every payout can be recomputed from published leaf lists. |
| **Repository** | https://github.com/justbiar/kalibra |
| **Live demo** | https://kalibra.selfbiar.workers.dev (Next.js on Cloudflare Workers, talks to KalibraPool on Fuji) |
| **Demo site** | https://kalibra-demo.selfbiar.workers.dev (no wallet needed: two throwaway browser wallets, gas and Demo USDC from a faucet, real Fuji transactions) |
| **Demo video** | [https://www.youtube.com/watch?v=r2t57bPo8Mc](https://www.youtube.com/watch?v=r2t57bPo8Mc) (Turkish narration, subtitles on screen, 2:48) |
| **Pitch deck** | https://kalibra.selfbiar.workers.dev/deck (web slides in Turkish; arrow keys to move, `?all=1` for every slide on one page) |
| **L1 site** | https://kalibra-l1.selfbiar.workers.dev (the same app on Kalibra L1, our own Avalanche L1: gas is the platform's KALI token, no wallet needed) |
| **Network** | Avalanche Fuji (43113) and Kalibra L1 (288960), an Avalanche L1 on Fuji |
| **L1 bonus claimed** | Yes: Kalibra L1, see [section 3.3](#33-own-avalanche-l1) |
| **Tech stack** | Solidity, Foundry, OpenZeppelin, Next.js 16, wagmi, viem, Cloudflare Workers + D1, OpenZeppelin merkle-tree, MCP |
| **Team** | Biar (solo), see [Team](#14-team) |
| **Status** | Partially working: KalibraPool v3 live and verified on Fuji and running on Kalibra L1, live frontend and API on three sites; the full flow (fund, stake, signed answers, check answers recorded on chain, slash by the contract's own rule, settle, veto, claim) is recorded on Fuji and on the L1 through the demo deployments, which use Demo USDC. The ICTT bridge that would bring Circle USDC to the L1 is deployed but not relayed |

## 2. Event partner technologies

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** Yes: Avalanche C-Chain (Fuji) with Circle's USDC on it. DT Cloud and Boundless: no, this version needs neither extra compute nor ZK proofs.

**What Avalanche does in this product:** every value transfer runs on Avalanche C-Chain. The company's project budget sits in the KalibraPool escrow in USDC, experts stake USDC to join, slashed stake goes to a pot that can only pay experts (the rest to the treasury, never back to the company), and experts claim their earnings with Merkle proofs. Fast finality matters for the UX: an expert stakes and starts working in the same minute, and a claim lands in the wallet within seconds once the challenge window closes. Low fees make per-task micro-payouts viable, and a cumulative root lets an expert claim many small earnings in one transaction.

**What you would lose on another EVM chain:** the contract is plain Solidity, but the product is not only the contract. Kalibra runs on its own Avalanche L1 (section 3.3) whose gas token the platform issues through the Native Minter precompile, so experts are paid in USDC without ever buying a gas token; the Fee Manager keeps fees fixed and tiny for 1 USDC task payouts; and ICM with ICTT is how Circle USDC on C-Chain is meant to reach that L1. A launch-your-own-chain-with-its-own-gas-token setup that still shares USDC and messaging with C-Chain is what Avalanche L1s give us. On C-Chain itself we use native Circle USDC, sub-second finality and low fees.

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | C-Chain (Fuji testnet) | Hosts KalibraPool: escrow, stakes, slashing, Merkle claims, veto window | Core (the project does not work without it) |
| Avalanche | Native USDC on C-Chain (Circle) | The unit of every payment, stake, fee and payout | Core |
| Avalanche | Own L1 (Builder Console, Native Minter, Fee Manager, Proof of Authority) | Kalibra L1 runs KalibraPool with KALI as gas handed out by the platform | Core for the L1 deployment |
| Avalanche | ICM (Teleporter) and ICTT | `ERC20TokenHome` on C-Chain and `ERC20TokenRemote` on the L1 to bring Circle USDC to Kalibra L1; deployed, registration message sent, not yet delivered (section 3.3) | Partial |
| Avalanche | Avalanche MCP server | Docs and contract lookups while building (through Claude Code) | Minor (build tooling) |

**Bonus tasks attempted:** Own Avalanche L1 (Kalibra L1, section 3.3): done, with the full flow running on it. ICM/ICTT for Circle USDC: deployed on both chains, message not delivered (section 3.3 lists every relay path we tried).

## 3. Onchain deployments

### 3.1 Contracts

| Network | Contract / purpose | Address | Explorer link | Verified source |
|---|---|---|---|---|
| Avalanche Fuji (43113) | KalibraPool v3 (main site): USDC escrow, expert stakes, check answers recorded on chain by proof, slashing only by the contract's own accuracy rule after a defense window, slashed stake kept from the company, signatures bound to chain and contract, cumulative Merkle claims, veto limited to two per pool | `0x6A4430687e076EC264ab22ac345679De6c680Dc0` | [Snowtrace](https://testnet.snowtrace.io/address/0x6A4430687e076EC264ab22ac345679De6c680Dc0) | Yes |
| Avalanche Fuji (43113) | KalibraPool v2 (main site until 5 Dec 2026; superseded by v3 after review: slashed stake returned to the company on close, the 80% rule lived only on the server, and signatures were not bound to one deployment) | `0xf152bc1ED8C29C9fB12112d526a264A37db9dBB6` | [Snowtrace](https://testnet.snowtrace.io/address/0xf152bc1ED8C29C9fB12112d526a264A37db9dBB6) · [deploy tx](https://testnet.snowtrace.io/tx/0x1d51b2e5fffb41e4c27ccd9a78ef9c87965f64ac1f9a06d315e8e364ae2a9a43) | Yes |
| Avalanche Fuji (43113) | USDC (Circle test token, not ours): every payment, stake and payout | `0x5425890298aed601595a70AB815c96711a31Bc65` | [Snowtrace](https://testnet.snowtrace.io/address/0x5425890298aed601595a70AB815c96711a31Bc65) | Circle |
| Avalanche Fuji (43113) | KalibraPool v3 for the demo site only (same code, paid in Demo USDC) | `0x38A0a26274d2A894FF7885F3288fA02B8b1D9e81` | [Snowtrace](https://testnet.snowtrace.io/address/0x38A0a26274d2A894FF7885F3288fA02B8b1D9e81) | Yes |
| Avalanche Fuji (43113) | KalibraPool v2 for the demo site (superseded) | `0x7bba598a6Ae37eC430E5c579023fFC88259F4CC5` | [Snowtrace](https://testnet.snowtrace.io/address/0x7bba598a6Ae37eC430E5c579023fFC88259F4CC5) · [deploy tx](https://testnet.snowtrace.io/tx/0x59d046067e0a16de6e9c7ab895d629fd0b10f941b284db03b7f44380b10ae30a) | Yes |
| Avalanche Fuji (43113) | KalibraPool v1 (main site until 5 Dec 2026; superseded by v2 after review: its operator could slash without proof and its company veto had no limit). The older demo transactions below ran on it | `0x260366133dE7c49e5f93d234a76615Daa0ecc4e1` | [Snowtrace](https://testnet.snowtrace.io/address/0x260366133dE7c49e5f93d234a76615Daa0ecc4e1) | Yes |
| Avalanche Fuji (43113) | KalibraPool v1 for the demo site (superseded) | `0x676edeF7dF21AB648bFbc9DFD957ac24E1bbd340` | [Snowtrace](https://testnet.snowtrace.io/address/0x676edeF7dF21AB648bFbc9DFD957ac24E1bbd340) | Yes |
| Avalanche Fuji (43113) | Demo USDC (`MockUSDC`, open mint, 6 decimals) for the demo site only; mocked, see section 13 | `0x9e1eB567330949E8AA709309fbCc67e5e405560A` | [Snowtrace](https://testnet.snowtrace.io/address/0x9e1eB567330949E8AA709309fbCc67e5e405560A) · [deploy tx](https://testnet.snowtrace.io/tx/0x05cd73d30d37aa291f57b96666e606e3e3135b929c1fca03371aea89ddbe376c) | Yes |

### 3.2 Transactions the demo shows

The first rows ran on KalibraPool v3 (check answers on chain, slashing by the contract's own rule, slashed stake kept from the company). The rows after them ran on v2 and v1 before the upgrades and stay as a record.

| What happens | Network | Explorer link |
|---|---|---|
| v3, demo site: a test project with three hidden check tasks; two experts stake. An expert settles: every signed check answer goes on chain, right ones too (honest 3 of 3, cheater 1 of 3), the honest expert's root is posted, and the cheater earns nothing | Avalanche Fuji (43113) | [createPool](https://testnet.snowtrace.io/tx/0x1868a82f9bb23e1e5ad697b247b5141ab44cad94adb61ea8494ede53deecb80f) · [stake](https://testnet.snowtrace.io/tx/0xf90d8ff525aceb8a377872a74cd9cbc4475b85a98a19edb1abd4c7a5cf0c38f4) · [recordChecks, honest](https://testnet.snowtrace.io/tx/0xfcbdf8fa2a4b2bba680930348258f9553dc583163ccf59ed464fab9b08baa6cb) · [recordChecks, cheater](https://testnet.snowtrace.io/tx/0x220efcdf7dd30ff6a013c8902da9acca2dc007e61922c3b2b0c7232e939f9b96) · [postRoot](https://testnet.snowtrace.io/tx/0xf875a25c6e6675c577e4415a66c3013f72e9e241cf23ce4f8b38b898402eb224) |
| v3, demo site: inside the defense window nobody can slash (the company's direct `slash` call reverts); the honest expert claims 4 USDC; after the window the next settle slashes the cheater by the contract's rule (2 of 3 checks wrong, 33%), and the stake goes to the slashed pot, not the company's budget | Avalanche Fuji (43113) | [claim](https://testnet.snowtrace.io/tx/0xb62a41e4c588d26019213eb8ef2e4e1ad3e76a791b666c33b45f91dfead67d7c) · [slash](https://testnet.snowtrace.io/tx/0xd6b0efa46c0f8e5fc6e86fe1cd97b5b7848e3e5d0fa9aafeacb60e9df0e3d9db) |
| v3, demo site: the company vetoes a payout; the vetoed answer is graded again and paid in the next root; after a second veto a third is refused | Avalanche Fuji (43113) | [veto 1](https://testnet.snowtrace.io/tx/0x1d0c7c84922a8daaeb3adbf0ce2d92e3b36bede0f9f76051995aa151a0083cf0) · [re-posted root](https://testnet.snowtrace.io/tx/0x8025c2a10979b2fdcb72556094820e1ecc43fcd7ef10b82ccce0e6d378b46187) · [veto 2](https://testnet.snowtrace.io/tx/0x16927346038956dc309a6ea4f036ca068ea192b73230c3df18805d6d6e3d4c54) |
| v3, Kalibra L1: a test project with three hidden check tasks; two experts stake. An expert settles: every signed check answer goes on chain, right ones too (honest 3 of 3, cheater 1 of 3), the honest expert's root is posted, and the cheater earns nothing | Kalibra L1 (288960) | [createPool](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xf5e715b61a94ceae894e8863590985857b1fd7da5e79dd18ec0b5d0c414c239c) · [stake](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x4c0066bbd8b3598d8b1de77385b8911ef89670e9aa1a8bc572f55ef589363917) · [recordChecks, honest](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xd45cabab6fb414252fa7a48b926fe1eccdbc60149443d826656530d64798c362) · [recordChecks, cheater](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x69f09e982d4dfb1137869b6c5443a1306c19a159b02fb8b0c2a1611ffc307ead) · [postRoot](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x09db3abfcf3562f27fccb0a262c67a66c6efc773216abbe042d3e5c3c782a844) |
| v3, Kalibra L1: inside the defense window nobody can slash (the company's direct `slash` call reverts); the honest expert claims 4 USDC; after the window the next settle slashes the cheater by the contract's rule (2 of 3 checks wrong, 33%), and the stake goes to the slashed pot, not the company's budget | Kalibra L1 (288960) | [claim](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xf22adfa2276ba4ba5e215997e25c59206ff6866ea6534ec305e6e94ee9cd0d2e) · [slash](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xf8009a0ddd5a477f9c9ab63eaa9dcbf517509ee519226f090b9a181c0d5bb6d3) |
| v3, Kalibra L1: the company vetoes a payout; the vetoed answer is graded again and paid in the next root; after a second veto a third is refused | Kalibra L1 (288960) | [veto 1](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x3fd226b22591c6bb1d3632cb3045e1b98de91c88013cf8bf426e1583e675c9b8) · [re-posted root](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x350a3a17058c118aa90aa3136930e3f597a1f05f6350094cd6a36a554aba9430) · [veto 2](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x6fd1201bf275c471fdc17114cc9ad3393e14f2bbd7e5fd0d84d95028349c01eb) |
| KalibraPool v3, main site: the operator posts three sample projects funded with 6 Circle USDC each: open to everyone (#1), GitHub only (#2), ORCID only (#3) | Avalanche Fuji (43113) | [createPool #1](https://testnet.snowtrace.io/tx/0xd3bbbf5ee96837c042f7645228961be9efce7b673ab1ffef8f4b6970c718f31e) · [#2](https://testnet.snowtrace.io/tx/0x4ba2ce5508d980f2956454502214b1fedc226d1c10bff62dad9a57a1ddfb7fb6) · [#3](https://testnet.snowtrace.io/tx/0x9995ae6ea2ab222b7655e7cc842e2d54ecff21ff0d201ea417b3ee7080342bd9) |
| KalibraPool v2, main site: the operator posts three sample projects funded with 6 Circle USDC each: open to everyone (#1), GitHub only (#2), ORCID only (#3) | Avalanche Fuji (43113) | [createPool #1](https://testnet.snowtrace.io/tx/0x20a3e1e7f61fc818dd5ba257b40877b148b0b1e1a0236a1db3c2bb02cc2c75ea) · [#2](https://testnet.snowtrace.io/tx/0x099d6041140501b5bee45ffda1d1c4b69f6ba7f9d631d19ed19d76a72de4e616) · [#3](https://testnet.snowtrace.io/tx/0xa6ec7104eb0e82b27526d850f8e04477b2a6432df48460ac9a2d097d815c925b) |
| KalibraPool v2, main site: the same three sample projects in Turkish, funded with 1.2 Circle USDC each: open to everyone (#4), GitHub only (#5), ORCID only (#6) | Avalanche Fuji (43113) | [createPool #4](https://testnet.snowtrace.io/tx/0xde7853432f47b79b17d1c641f156e04ee0927531e72877cf699f36cb9237a404) · [#5](https://testnet.snowtrace.io/tx/0xd4958890e49b99813ad56f66b30d1065ada409a857b61fa6c3451f251b668293) · [#6](https://testnet.snowtrace.io/tx/0xe83ea482b11b463f9196d5ed397c640b5231635632f4aacfd1a0ef509d61af45) |
| KalibraPool v2, demo site: a test project with one hidden check task; two experts stake 2 Demo USDC each | Avalanche Fuji (43113) | [createPool](https://testnet.snowtrace.io/tx/0xa8040efdf78f851b33591ff0e30e34e1675da2a4d98ab06e49f8f133c0a92ef1) · [stake](https://testnet.snowtrace.io/tx/0xc90f1fa4899919c0a5ada199ffb4fa56e9356f1f206daa2764dc6e3196a1bbe6) |
| v2, demo site: an expert (not the company) settles. The cheater who got the check task wrong is slashed by proof (under the earlier rule, where one wrong check answer was enough): the contract checks the committed check answer against the cheater's own signed answer | Avalanche Fuji (43113) | [slash](https://testnet.snowtrace.io/tx/0xac0d97edac30d030274cf30c82adbd614e41075bfb246877c7af60aba94e9cae) · [postRoot](https://testnet.snowtrace.io/tx/0xeccf1793e6fb3f1becc7b10bebea079611a86d40feaf7e1493263db02ec2fb1f) |
| v2, demo site: the honest expert claims 2 Demo USDC after the challenge window | Avalanche Fuji (43113) | [claim](https://testnet.snowtrace.io/tx/0x2b45205bad078dc56be23f9d0a7a4227eebf02509d2ba87c5326967435ac7415) |
| v2, demo site: the company vetoes a payout; the vetoed answer is graded again and paid in the next root; after a second veto a third is refused | Avalanche Fuji (43113) | [veto 1](https://testnet.snowtrace.io/tx/0x7c43b30fba85bef0d89009d87d2fdc7caf67052f42b3edbebbe20754a9b2eeb5) · [re-posted root](https://testnet.snowtrace.io/tx/0x0782dc06c7616b76f70df4f1a9ae4590917eaf6df5159f6b007e432a4d47e4cd) · [veto 2](https://testnet.snowtrace.io/tx/0xdda980b83917ce2cdd4f2d96fab2b8fd735350154fa6b389cd0a9e23b4062884) |
| v2, Kalibra L1: the same run on the L1: two experts stake, an expert settles, the cheater is slashed by proof | Kalibra L1 (288960) | [createPool](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xa38693b2dee4b2ae9f5507b72d60889361fea900fef3ddbac4281a3d2ffd167e) · [stake](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xa2f515a6ee9d5bad7f72834d04ce64d6df86a3f7a5dac89692b727473c92a2b1) · [slash](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x521c6ed8ea05ee7b245df830296e1aa1e0ad3726623e2262ab998c2fd37d9440) · [postRoot](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xe07a6261d4336f20b229e236a6e7ba454d45664f5864e60ce8c7ce5cc9472bc5) |
| v2, Kalibra L1: the honest expert claims; the company's two vetoes and the re-posted root | Kalibra L1 (288960) | [claim](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x1fcc7845d819cc89c8ff2f25a7d54a87a2005cab0dea97a184b0177cf6caf327) · [veto 1](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x014591aa2adee4db71a92b0507b75194a9f8bff9099f80e3b0171d732c774855) · [re-posted root](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xc460274ec12d503904ba833151ec44544a845dd216917bb6d2457d2cd64f3404) · [veto 2](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x90efaf634eaa50db262c942b2dc5b98d59947ee382264ea1d38bd2feaf61e2e0) |
| v2: the three sample projects re-posted on the demo site (#3 to #5) and on Kalibra L1 (#3 to #5) | Fuji and Kalibra L1 | [createPool Fuji #3](https://testnet.snowtrace.io/tx/0xb940cae47672e124ab5bdccea5317243b408edbb35deb44c36758aaef66b1d95) · [createPool L1 #3](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x4a420f6dd6677deb36f017b85d0ed736502d258bd85b6979e0687527b2edefc1) |
| Company opens the "Biyoloji AI Yanıt Karşılaştırması" project from the live site: 10 USDC locked in escrow (9.75 USDC budget after the 2.5% fee), 2 USDC minimum stake | Avalanche Fuji (43113) | [createPool](https://testnet.snowtrace.io/tx/0x16a3605e70560f7b4bb08bafaf1c02a3254f64bde5f675e108ba7a4d1983fa73) |
| Demo site: a company opens "Rank model answers on Solidity security" and locks 20 Demo USDC (19.5 after the fee) | Avalanche Fuji (43113) | [createPool](https://testnet.snowtrace.io/tx/0x5c8cdcf10a98650d288b092ba5183ce60b74f2d946c7c9d558e1fe2f64e81c0f) |
| Demo site: an expert stakes 2 Demo USDC to join | Avalanche Fuji (43113) | [stake](https://testnet.snowtrace.io/tx/0x59da47ade9832f2576522a40a0c90484182698b35ceae36b35ae5cc504307135) |
| Demo site: the company settles; the operator posts the epoch 1 Merkle root (5 answers paid, 5 Demo USDC) | Avalanche Fuji (43113) | [postRoot](https://testnet.snowtrace.io/tx/0xb46ce374a1ab86b549d9fbddc301b8599cf3034d7f7e2bf86f74dacfb52a97de) |
| Demo site: after the 120 s challenge window the expert claims 5 Demo USDC with a Merkle proof | Avalanche Fuji (43113) | [claim](https://testnet.snowtrace.io/tx/0xb6c7f2b4e450ac3f6e34357a34019d61a321bbcc40f028c24a68efc3e4ae37a0) |
| Demo site: three sample projects posted by the operator: open to everyone (#2), GitHub only (#3), ORCID only (#4) | Avalanche Fuji (43113) | [createPool #4](https://testnet.snowtrace.io/tx/0x56bc373990bc48e0ba18d61081f38bd9ec59e37893f6ebe723e378c663e3cb08) |
| Demo site: a visitor's demo expert with a simulated ORCID iD stakes in the ORCID-only project | Avalanche Fuji (43113) | [stake](https://testnet.snowtrace.io/tx/0x7da934e2240d2c101b083ce8178c101b5994cde250e5d141c0fc2ea7d472b334) |
| Demo site: the visitor settles the sample project; the operator posts the payout root (5 answers paid) | Avalanche Fuji (43113) | [postRoot](https://testnet.snowtrace.io/tx/0xe205ecad403ac6100a793ea5d3ae8af8359c5aeb640928110d89726c9ec29ed9) |
| Demo site: the visitor claims 5 Demo USDC after the challenge window | Avalanche Fuji (43113) | [claim](https://testnet.snowtrace.io/tx/0x5d3e9d7ae4d43330c4b04319bcb94b7f12b464f1c8b7611c62c34ffbc346863a) |
| Kalibra L1: the operator posts three sample projects, open to everyone (#1), GitHub only (#2), ORCID only (#3) | Kalibra L1 (288960) | [createPool #1](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x037d1c6c9ac546df6e6febf6dcf047e2e6d7419c5a4e73928482bc5ef928246f) |
| Kalibra L1: a visitor's demo expert, funded with KALI gas by the platform, stakes 2 Demo USDC in project #1 | Kalibra L1 (288960) | [stake](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x556fd5070bb4513812a15e29de0a3c0ac164390525645bf827b33868fa8aeea6) |
| Kalibra L1: the visitor settles; the operator posts the payout root (5 answers paid, 5 Demo USDC) | Kalibra L1 (288960) | [postRoot](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xdfed985ae04ae23d42a4c44dfd2bf707be6d2efd69d27aba293915cf776e26d1) |
| Kalibra L1: after the 120 s challenge window the expert claims 5 Demo USDC with a Merkle proof | Kalibra L1 (288960) | [claim](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xd471e2f7054da83ffcb93393c6e07f562e4c3428cad879e0f376c978a3173e0e) |

### 3.3 Own Avalanche L1

Kalibra L1 runs the same KalibraPool on its own Avalanche L1 on Fuji, created during the event with the Avalanche Builder Console. The live app for it is https://kalibra-l1.selfbiar.workers.dev (same code as the demo site: no wallet needed, built for trying the product).

| | |
|---|---|
| **Name / chain ID** | Kalibra L1 · `288960` · blockchain ID `2KnV7gL1mKfGnhzbG8NY3hpLv69P1LCaam8DdK6mt4qdPgXx3W` · subnet ID `2h2f7C9dhiKnvhqBfpM7GSBQG2cDRZcfC2fVw3ng25D2cCfTkY` |
| **RPC URL** | `https://managed-nodes.avax.network/ext/bc/2KnV7gL1mKfGnhzbG8NY3hpLv69P1LCaam8DdK6mt4qdPgXx3W/rpc` (an Ava Labs managed testnet node) |
| **Explorer** | https://kalibra-l1.selfbiar.workers.dev/l1 : a small explorer built into the app that reads transactions, addresses and blocks straight from the RPC. The Avalanche Explorer does not index this L1 yet, so every link in this section goes there; anyone can check the same data with `cast` against the RPC |
| **Gas token, validators, allowlists** | Gas token `KALI`, issued by the platform: Native Minter precompile on (admin: the owner wallet). Proof of Authority with one validator (the managed node). Fee Manager on. No transaction or deployer allowlist. Interoperability on: Warp and the Teleporter (ICM) messenger are in genesis |
| **Why not C-Chain** | Experts are paid in USDC and should never have to buy AVAX to get paid. On Kalibra L1 the platform issues the gas token and hands it to every expert wallet for free (the demo faucet does exactly this), and the Fee Manager lets it keep fees fixed and tiny, so a 1 USDC task payout is never eaten by gas. The labs that fund projects can run the validators. Company money is meant to stay as Circle USDC on C-Chain and reach the L1 through ICTT (below) |

**ICTT bridge for Circle USDC (deployed, not yet connected).** `ERC20TokenHome` on Fuji C-Chain wraps Circle's USDC and `ERC20TokenRemote` on Kalibra L1 mints it 1:1. The remote sent its registration message over ICM ([tx](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x3713f4ac9cddbbc175fe25bebb9679628290245658bf0612c04c29b2e9d42fd6)), but it has not been delivered to C-Chain: the Builder Console's managed ICM relayer failed to start for this L1, the public signature aggregator returned errors, the managed node does not serve Warp signatures, and a signature aggregator we built and ran ourselves (icm-services signature-aggregator v0.6.1) could not reach the L1's only validator, a managed node, over the peer-to-peer network (connected stake 0 of 100). On 5 Dec we also built `icm-relayer` from the same source and ran it ourselves with Fuji C-Chain and the L1 RPC configured: it stopped at the same step ("Failed to connect to a threshold of stake", connected weight 0 of 100). Avalanche's team confirmed the console error comes from their service, not from this L1. Until a relayer delivers it, KalibraPool on the L1 uses Demo USDC (an open test token, declared in section 13).

| Network | Contract / purpose | Address | Explorer link |
|---|---|---|---|
| Kalibra L1 (288960) | KalibraPool v3 (same source as the verified Fuji contract), paid in Demo USDC | `0x63277e4F3aA469A9479Efb35cfB3b67D29D7CBe2` | [address](https://kalibra-l1.selfbiar.workers.dev/l1/address/0x63277e4F3aA469A9479Efb35cfB3b67D29D7CBe2) |
| Kalibra L1 (288960) | KalibraPool v2 (superseded) | `0x8E6C9Ec3E934DcC6C0781528dAf693976DCb745d` | [address](https://kalibra-l1.selfbiar.workers.dev/l1/address/0x8E6C9Ec3E934DcC6C0781528dAf693976DCb745d) · [deploy tx](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0xc15cb6bed64f5f405491c1dcb880525e0b93251ee081dcb602e0a780ca8c9d40) |
| Kalibra L1 (288960) | Demo USDC (`MockUSDC`, open mint); mocked | `0x03e9a86Fe3e3AC1A127AADca7F442Fcb4917661E` | [address](https://kalibra-l1.selfbiar.workers.dev/l1/address/0x03e9a86Fe3e3AC1A127AADca7F442Fcb4917661E) · [deploy tx](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x0d138936a9cf37be05ef944bb55d5fa80656e3cf4e853a8def0d906a81fd1e88) |
| Kalibra L1 (288960) | ICTT `ERC20TokenRemote` (USDC on the L1, 6 decimals) | `0x9e1eB567330949E8AA709309fbCc67e5e405560A` | [deploy tx](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x10f38b7cb1e2188f53bc7a3d528805b00ef4f6301b8b4f5b14c3537c593b5cc5) |
| Kalibra L1 (288960) | `TeleporterRegistry` for the L1's ICM messenger | `0x260366133dE7c49e5f93d234a76615Daa0ecc4e1` | [deploy tx](https://kalibra-l1.selfbiar.workers.dev/l1/tx/0x9e925b8c1e244c3078ba5cf637e3c22987aa91d26856016b838a33e0d6d913ca) |
| Avalanche Fuji (43113) | ICTT `ERC20TokenHome` for Circle USDC | `0xfD5d105DcB06C64f76423C925D456a98De7987a1` | [Snowtrace](https://testnet.snowtrace.io/address/0xfD5d105DcB06C64f76423C925D456a98De7987a1) · [deploy tx](https://testnet.snowtrace.io/tx/0xd128e2ecd40836283971cf048d9940d009d8c988373b4313528c592b8205cde2) |

The `ERC20TokenRemote` on the L1 and the Demo USDC on Fuji share the address `0x9e1e…560A` by coincidence: the same deployer at the same nonce on two different chains.

## 4. Built at the event

- **First commit of the project:** 4 Dec 2026 (Istanbul, UTC+3), see the commit history. Work started after kickoff (2 Dec 2026, 19:00); the code was not under git before, so the history starts with one initial commit. The KalibraPool deploy transaction above is also after kickoff.
- **Open-source libraries / starter kits:** [DeFi Hackathon template](https://github.com/Zireaelst/defi-hackathon-template), [OpenZeppelin Contracts 5.7](https://github.com/OpenZeppelin/openzeppelin-contracts) (MerkleProof, SafeERC20, ReentrancyGuard, AccessControl), [forge-std](https://github.com/foundry-rs/forge-std), [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app), [@openzeppelin/merkle-tree](https://github.com/OpenZeppelin/merkle-tree), [wagmi](https://wagmi.sh), [viem](https://viem.sh), [@opennextjs/cloudflare](https://opennext.js.org/cloudflare), [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk), [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript), [zod](https://zod.dev), Tailwind CSS.
- **How you used AI:** Claude Code (Claude Opus 5.5) with the Avalanche MCP server wrote most of the code with me: the contract and its Foundry tests, the Next.js frontend and API routes, the settlement and Merkle logic, the Cloudflare deploy, the MCP server and this README. I designed the mechanism, and reviewed and tested the output. Inside the product, a DeepSeek model (through OpenRouter) runs the "Kalibra AI" project assistant and Claude drafts whole projects through Kalibra's MCP server (section 10).

---

## 5. Problem

AI labs buy expert feedback (RLHF, preference data, evaluations) through platforms like Scale AI, Outlier and Mercor. I work on these platforms myself, so this is first-hand:

- **Experts carry the payment risk.** Pay arrives weeks later, rates change mid-project, and accounts are paused without explanation, sometimes with unpaid work on them. Experts outside the US and EU also depend on PayPal or bank rails that are slow, expensive or unavailable.
- **Companies carry the quality risk.** Bots and low-effort labelers pollute data sets. Catching them needs reviewers and gold-standard tasks, and a banned cheater signs up again because cheating costs nothing.
- **Nobody can check the books.** Neither side can verify how much was earned, how much was paid, or why an answer was rejected.

Concrete scenario: a lab hires 50 Solidity experts to rank model answers for a week. Today the experts trust that the platform will pay, and the lab trusts that the platform filtered the bots. Both trusts fail regularly.

### 5.1 Market and competitors

AI labs already spend billions a year on expert human data. The figures below are for private companies, so they are press reports and analyst estimates, not filings.

| Company | Latest figure | Source |
|---|---|---|
| Scale AI (runs Outlier) | ~$29B valuation: Meta paid ~$14.3B for a 49% non-voting stake (June 2025). Outlier says it has paid out more than $500M to experts | [Wikipedia](https://en.wikipedia.org/wiki/Scale_AI), [Sacra](https://sacra.com/c/scale-ai/) |
| Mercor | $20B valuation, $750M Series D (November 2026). About $2B annualized gross revenue (June 2026, The Information) | [AI Magazine](https://aimagazine.com/news/mercor-how-the-ai-training-firm-hit-a-us-20bn-valuation), [Sacra](https://sacra.com/c/mercor/) |
| Surge AI | ~$1.2B revenue in 2024 without outside funding; valuation talks reported near $25B, no round closed | [Dealroom](https://dealroom.co/charts/surge-ai-deep-dive) |
| micro1, Turing, Handshake | micro1 ~$4B (reported, unconfirmed); Turing $2.2B (March 2025); Handshake ~$1.1B annualized gross revenue (April 2026, Sacra estimate) | [AI Training Jobs](https://aitraining.jobs/research/ai-training-industry-funding/2026-11), [AI Work Expert](https://www.aiworkexpert.com/blog/human-data-industry-2026) |

**Market size (bottom-up, our estimate):**

| | Size | How we got it |
|---|---|---|
| TAM | ~$5B+ a year | Sum of the gross revenue of the four largest expert-data platforms (Mercor ~$2B, Surge ~$1.2B, Scale ~$1B, Handshake ~$1.1B). Analyst reports put "AI data labeling" anywhere from $1.6B to $20B for 2025 depending on scope ([Mordor Intelligence](https://www.mordorintelligence.com/industry-reports/ai-data-labeling-market), [The Business Research Company](https://www.thebusinessresearchcompany.com/report/data-labeling-solution-and-services-global-market-report)), so we use the platforms' own numbers instead |
| SAM | ~$3B+ a year | The share of that money paid to experts: contractors keep about 60–70% of gross billings (estimate reported for Mercor). This is the flow Kalibra moves into escrow and USDC claims |
| SOM (first 12 months) | $1.2M in budgets, ~$30K revenue | Assumption: 5 labs × $20K budget a month × 12 months, at the 2.5% fee |

**Competitors compared:**

| | Outlier (Scale) | Mercor | Surge AI | Kalibra |
|---|---|---|---|---|
| Payment guarantee | Platform promise | Platform promise | Platform promise | Budget locked in an escrow contract |
| Intermediary share | Not disclosed | ~30–40% (estimate) | Not disclosed | 2.5% |
| Response to cheating | Account ban | Account ban | Account ban | Slashed stake |
| Earnings record | Closed, internal | Closed, internal | Closed, internal | Merkle root onchain, leaf list public |
| Payment rail | Traditional processors | Traditional processors | Traditional processors | USDC on Avalanche |

The incumbents are strong at sourcing experts and selling to labs; Kalibra does not compete on that first. It replaces the trust layer between them: who holds the money, what cheating costs, and who can check the books.

## 6. Solution

Kalibra replaces both trusts with a contract on Avalanche.

1. **The company posts a project.** It describes the work, uploads tasks (two model responses per prompt), marks some as hidden check tasks with known answers, and locks the budget in USDC in KalibraPool. Only the Merkle root of the salted check answers goes onchain, so they stay secret until one is used to slash. Task text is redacted in the browser before it leaves the machine (API keys, tokens, private keys, emails, IBANs, phone numbers, high-entropy strings).
2. **Experts stake to join.** An expert connects a wallet, fills a profile, can verify their GitHub account (a badge with account age and public work) and their ORCID iD (for researchers: a badge with the count of public works), both through OAuth. If the project has a qualification test (a short multiple-choice exam the company or Kalibra AI writes), the expert passes it first: it is unpaid, failing costs nothing, a retry opens after 24 hours, and the correct answers never leave the server. Then the expert stakes USDC (the project's minimum stake). Stake is skin in the game.
3. **Experts work.** They compare response A and B for each prompt. Check tasks look like any other task. Active time per task is tracked (tab visible, input in the last 30 seconds). Projects pay either per accepted answer or per hour of that active time, at most 10 minutes per answer; Kalibra AI picks the style when it drafts a project (hourly for long, careful tasks) and the company can change it. Hourly projects show a timesheet with a pause button. Because the browser measures that time, the server bounds it with its own clock: a batch of answers cannot claim more time than really passed since the expert opened the tasks or sent the previous batch, and the server records the chain block at both ends so the window can be checked against block timestamps.
4. **Settlement.** The company or any staked expert settles an epoch: a wrong check answer is not paid, but one mistake costs nothing else, since nobody knows everything. An expert whose accuracy on the pool's check tasks falls below 80% (with at least 3 answered and at least 2 wrong) earns nothing that epoch. Every signed check answer, right or wrong, is recorded onchain with `recordChecks`: the contract checks the company's committed check answer against the expert's own signed answer. The contract enforces the same 80% rule itself and lets a `slash` through only a full challenge window after the expert's last wrong answer, so a company that records only the wrong answers cannot slash: the right ones are on chain before any stake moves. Slashed stake goes to a separate pot that can pay experts through a root; what is left of it at close goes to the treasury, never to the company, so a company gains nothing from a slash. Everyone else earns the per-task rate. A cumulative Merkle root of all earnings is posted with `postRoot`, and the leaf list is published so anyone can recompute it.
5. **Challenge window.** The company downloads every answer of its project (CSV or JSON: expert, task, choice, check result, active time, block window, paid or not and why, amount) and can recompute each leaf before deciding. It can veto a root during the window, at most twice per project. A veto keeps the money in escrow and moves the project's deadline so a corrected root can still be posted; the vetoed answers are graded again in the next epoch. After two vetoes a root stands. Any expert with a stake can trigger settlement, so pay never waits on the company.
6. **Claim.** Experts claim their USDC with a Merkle proof and receive only the difference to what they already claimed. After the project ends, experts withdraw their stake and the company takes back any budget no root assigned.

**What makes it different:** the budget sits in an escrow the platform cannot touch and the company cannot cancel earnings with vetoes or profit from a slash, and cheating has a price (slashed stake, by a rule the contract enforces) instead of a ban. Payouts are verifiable: the root, the total and the leaf list are public.

**Business model:** a platform fee of 2.5% of each project budget, taken at deposit (capped at 10% in the contract). Companies pay it; experts keep 100% of their earnings. Roadmap revenue: selling finished data sets to AI agents per request, with royalties back to contributors.

### 6.1 Go to market and unit economics

**Who comes first: experts, then labs.** A labeling market is worth little without trusted experts, and that side is where the founder already works.

1. **Experts.** Communities of people who already work on Outlier, Mercor and similar platforms (Discord servers, Reddit, Turkish expert groups). The message answers their two complaints: payment sits in a contract before work starts, and nobody loses an account without a reason (a cheater loses a stake, with the proof onchain).
2. **Small AI teams.** Startups, open-source model teams and university labs that are below the minimum budgets of managed vendors. The message: no minimum, a 2.5% fee, and payouts anyone can check. The ORCID filter exists for research labs.
3. **Pilot.** One lab, 20 experts, four weeks. Measured: time from answer to payout, check-task pass rate, share of experts who come back for a second project.
4. **Channel.** The Avalanche ecosystem (Team1 Türkiye, teams building AI agents on Avalanche who need evaluation data).

**Unit economics of one project** (assumptions, not measured):

| Line | $20K project | Basis |
|---|---|---|
| Platform revenue | $500 | 2.5% fee taken at deposit |
| Onchain cost | under $5 | one `postRoot` per epoch plus a `slash` per caught cheater; C-Chain gas is cents per transaction, and on Kalibra L1 the platform's own KALI pays it |
| Infrastructure | about $5 a month in total | Cloudflare Workers and D1, shared by every project |
| Gross margin | about 99% | revenue minus onchain cost |
| Paid to experts | 100% of the budget | the fee is taken from the company's deposit, not from earnings |

The fee is set low on purpose: incumbents keep an undisclosed or estimated 30–40% margin (section 5.1), and a low take rate is the reason a lab tries a new vendor. At the 12-month target (section 5.1, SOM) the revenue is about $30K: it covers infrastructure, not a team, so the plan depends on more labs per month, not a higher fee.

## 7. Demo

Live: https://kalibra.selfbiar.workers.dev. Key screens: the landing page with live pool stats read from the contract; Explore (open projects); the apply drawer (connect, profile, stake); the task workspace (A/B choice with keyboard shortcuts, answer history, claim); Earnings; and Post a project (with Kalibra AI or manually, browser redaction, review and fund).

**Fastest way, no wallet:** open https://kalibra-demo.selfbiar.workers.dev and press **Enter demo**. The browser gets two throwaway wallets (a company and an expert, kept in localStorage), and a faucet sends each a little Fuji AVAX for gas and 200 Demo USDC. A bar at the bottom switches between the two roles. The demo expert gets a ready profile and the project form comes prefilled, so nothing has to be typed. Three sample projects are open to join: one open to everyone, one that requires a verified GitHub account and one that requires a verified ORCID iD; on the demo site a one-click **Verify (demo)** button links a simulated account, labeled as simulated. Visitors may settle these sample projects themselves to see the payout and claim it. Every step runs as real Fuji transactions against the demo KalibraPool, without a wallet extension.

**How to try it with your own wallet (main site):**

1. Add Avalanche Fuji to your wallet. Get test AVAX from the [Avalanche faucet](https://build.avax.network/console/primary-network/faucet) and test USDC from [Circle's faucet](https://faucet.circle.com) (pick Avalanche Fuji).
2. As a company: open **Post a project**, pick **With Kalibra AI**, describe what you want labeled, answer its questions, then review the draft and fund it (approve, then create the pool). Or fill the form manually and paste an API key into a task to see it turn into `[REDACTED]`.
3. As an expert (a second wallet): open **Explore**, pick the project, complete the profile, **Stake & join**, then answer tasks and submit.
4. Back as the company: open **My projects** and **Settle**. After the challenge window, the expert claims on the **Earnings** page.

Without a wallet you can still browse the site, chat with Kalibra AI and call the MCP server.

## 8. Architecture

```mermaid
flowchart LR
    Company([Company]) --> Web[Next.js app on Cloudflare Workers]
    Expert([Expert]) --> Web
    Web --> Wallet[Browser wallet: wagmi + viem]
    Wallet -->|createPool, stake, vetoRoot, claim, withdrawStake, closePool| Pool[(KalibraPool on Fuji)]
    Pool <-->|USDC transfers| USDC[(Circle USDC on Fuji)]
    Web -->|EIP-191 signed requests| API[API routes: tasks, answers, settle, payouts]
    API --> D1[(Cloudflare D1: tasks, answers, epochs, leaf lists)]
    API -->|operator key: postRoot| Pool
    API -->|slash with proof: check answer + expert's signed answer| Pool
    API -->|reads pools and stakes| Pool
    Web --> Assistant[Kalibra AI assistant]
    Assistant --> LLM[DeepSeek via OpenRouter]
    Web --> Gen[Task generator]
    Gen --> Claude[Anthropic Claude]
    Agents([Claude, ChatGPT, Gemini as MCP clients]) --> MCP[MCP server at /api/mcp]
    MCP --> D1
    MCP -->|reads| Pool
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| KalibraPool | Escrow per project, stakes, slashing, cumulative Merkle roots with veto window, claims, fees | Solidity 0.8.28, OpenZeppelin 5.7 |
| Web app | Expert pages (Explore, Work, Earnings, Profile) and company pages (Post a project, My projects); browser redaction; wallet transactions | Next.js 16 App Router, Tailwind 4, wagmi 3, viem 2 |
| API routes | Task upload (checked against the onchain check-answer hash), answer intake (needs a stake), settlement, payouts and proofs, profiles; every write is an EIP-191 signed request | Next.js route handlers on Cloudflare Workers |
| GitHub verification | Ties a GitHub account to a wallet: GitHub OAuth confirms the account and the server parks its public profile under an HttpOnly cookie ticket (no token kept); the next signed profile save attaches it to the wallet; one GitHub account per wallet | GitHub OAuth App (web flow) |
| ORCID verification | Same flow for researchers: ORCID OAuth with the `/authenticate` scope returns the ORCID iD and public name, the server counts public works once, parks it under a cookie ticket (no token kept), and the next signed profile save attaches it; one iD per wallet | ORCID Public API (OAuth) |
| Settlement | Grades answers, slashes cheaters, builds the cumulative tree, posts the root, handles vetoed epochs | @openzeppelin/merkle-tree, viem operator wallet |
| Data store | Tasks, answers, epochs, leaf lists, profiles, AI drafts | Cloudflare D1 |
| Kalibra AI | Chat assistant that interviews a company and drafts a project | DeepSeek model via OpenRouter |
| Task generator | Drafts task sets with check tasks from a brief | Anthropic Claude |
| MCP server | Lets AI assistants list projects, read expert earnings and draft projects | @modelcontextprotocol/sdk, Streamable HTTP |

**Key flows:** *Answer.* The expert's wallet signs the Merkle root of each batch of answers (leaves `(keccak256(taskId), choice)`); the server stores every answer with that signature and its proof. *Settle and claim.* The company, any expert with a stake, or the operator calls `POST /api/pools/:id/settle` with a signed message. The server loads every expert's new answers, checks them against the hidden check answers and computes each expert's check accuracy over the whole pool. A wrong check answer is not paid. For an expert below 80% accuracy (at least 3 check answers, at least 2 wrong) none of the new answers are paid. The server records every new signed check answer with `recordChecks(poolId, expert, proofs)`: each proof is the check answer with its leaf salt and Merkle proof against the pool's `honeypotHash`, plus the expert's signed batch root, signature and answer proof. It then calls `slash(poolId, expert)` for every expert the contract's own rule allows (at least 3 recorded, at least 2 wrong, under 80%, a new wrong answer since the last slash, and a full challenge window since it was recorded). The contract verifies both, recovers the signer, and slashes at most `minStake` per check task (their stake moves into the budget). Answers given in under 3 seconds of active time are not paid. Active time comes from the browser, so `POST /api/pools/:id/answers` cuts a batch whose total is above the time the server clock saw pass (since the expert first opened the staked pool's tasks, or since the previous batch) by one factor across its answers, keeps the browser's figure as `claimedMs`, and stores the block numbers at both ends of the window. Everyone else earns the per-task rate, added to their previous cumulative total. The server builds a StandardMerkleTree of `(poolId, account, cumulative)`, calls `postRoot(poolId, root, total)` and stores the leaf list. The contract refuses a total above the budget or below the last final total. When the challenge window passes without a veto, the root is final, `GET /api/pools/:id/payouts` returns the expert's proof, and `claim` pays `cumulative - claimedOf` in USDC.

**Design decisions:**
- **Cumulative Merkle roots instead of per-answer transfers.** One root per epoch pays any number of experts and tasks, and an expert can claim many epochs in one transaction. A new root can never lower the total, so a claim is never undone.
- **Bounded operator.** Payouts are graded off-chain, so the operator is trusted to post a fair root, but its power is bounded onchain: it cannot post more than the budget, it cannot lower a final total, the company can veto a root during its window, leaf lists are public, and the company can download every answer behind them (`POST /api/pools/:id/export`, signed by the pool's company wallet) to recompute each leaf. It cannot slash on its own word: answers are recorded by proof (the company's committed check answer and the expert's own signature, bound to this chain and contract), and `slash` applies only the accuracy rule written in the contract.
- **Veto with a limit.** The company can veto at most two roots per project, each veto pushes the project's deadline back by two challenge windows so a corrected root can still be posted, and the vetoed work is graded again. A company cannot keep experts unpaid by vetoing until the project closes.
- **Economic anti-cheat.** Stake plus hidden check tasks plus slashing make cheating cost money. Activity tracking is only a helper signal.
- **Nobody profits from a slash.** Slashed stake can only pay experts through a root, and what is left at close goes to the treasury, so neither the company nor the operator has a reason to push a slash. A veto cannot cancel pay either: the money stays in escrow and the vetoed work is paid in the next root.

### 8.1 Security and risks

All contract tests are in `contracts/test/KalibraPool.t.sol`: 39 Foundry tests, including 2 fuzz tests at 512 runs each. `web/scripts/e2e.ts` runs the whole backend and contract flow against a local chain.

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | Yes | `nonReentrant` on every function that moves USDC (createPool, topUp, closePool, stake, withdrawStake, claim); state updated before transfers; SafeERC20 | `test_claim_twiceReverts`, `test_claim_cumulativePaysOnlyDelta`, `test_withdrawStake_onlyAfterEndAndWindow` |
| Oracle manipulation / stale prices | No | No price feeds; every amount is in USDC | N/A |
| Liquidation / insolvency / bad debt | Yes (solvency) | A root's total cannot exceed the pool budget; claims cannot exceed the final root total; close refunds only `budget - rootTotal`; stakes are tracked apart from the budget | `testFuzz_solvency`, `test_postRoot_totalAboveBudgetReverts`, `test_closePool_refundsUnassignedBudgetOnly`, `test_closePool_waitsForLatePendingRoot` |
| Access control (admin, upgrade, pause) | Yes | AccessControl: OPERATOR_ROLE for postRoot, DEFAULT_ADMIN_ROLE for setFee (capped at 10%). Only the pool's company can veto or close. No upgrade proxy, no pause | `test_postRoot_onlyOperator`, `test_veto_onlyCompany`, `test_setFee_onlyAdminAndCapped`, `testFuzz_cannotClaimForOthers` |
| Unfair slashing | Yes | Answers are recorded by proof, not by role: the check answer must be in the company's `honeypotHash` committed at creation (per-leaf salt keeps the others hidden) and the expert's answer in a batch root the expert signed for this pool on this chain and contract. Right answers count as much as wrong ones. `slash` applies the rule written in the contract (at least 3 recorded, at least 2 wrong, under 80%, a new wrong answer each time) and waits a full challenge window after the last wrong one, in which the operator records the right answers, so cherry-picked wrong answers cannot slash. At most `minStake` per slash, not after stakes unlock | `test_recordChecks_byAnyoneCountsRightAndWrong`, `test_recordChecks_needsTheExpertsOwnSignature`, `test_recordChecks_badProofsRevert`, `test_slash_singleWrongAnswerNeverCostsStake`, `test_slash_followsTheRuleAfterTheDefenseWindow`, `test_slash_cherryPickedWrongAnswersAreOutweighed`, `test_slash_eachTimeNeedsANewWrongAnswerAndCostsAtMostMinStake`, `test_slash_afterStakesUnlockReverts` |
| Company profits from slashing | Yes | Slashed stake is kept apart from the company's budget (`slashed`): roots may draw on it to pay experts, and what is left at close goes to the treasury, never to the company | `test_closePool_sendsUnusedSlashedStakeToTreasuryNotCompany`, `test_postRoot_canPayExpertsFromTheSlashedPot`, `testFuzz_solvency` |
| Signature replay across deployments | Yes | Every signed message (and `answersDigest` on chain) carries the chain id and the KalibraPool address, so a signature for the main site, the demo or the L1 proves nothing on another | `test_recordChecks_needsTheExpertsOwnSignature`, `test_answersDigest_matchesWebClient` |
| Company withholds pay with vetoes | Yes | At most two vetoes per pool; each veto moves the pool's deadline (`closesAt`) to two challenge windows later, so closePool cannot refund the budget before a corrected root is posted and final; vetoed answers are graded again; any staked expert can trigger settlement | `test_veto_limitedAndExtendsDeadline`; e2e: "third veto is refused", "vetoed work is graded again" |
| Decimals and rounding | Yes | USDC has 6 decimals everywhere; the fee is `deposit * feeBps / 10000`, rounded down in the company's favour; payouts are integer amounts set off-chain | `test_createPool_locksDepositAndTakesFee`, `test_topUp_addsToBudgetWithoutFee` |
| Front-running / MEV | Low | Claims are bound to `msg.sender` through the leaf, so a copied proof is useless to anyone else. Check answers are committed as a Merkle root of salted leaves at pool creation; revealing one to slash reveals no other | `testFuzz_cannotClaimForOthers`, `test_claim_wrongAmountOrProofReverts` |
| First-depositor / share inflation (vaults) | No | No shares; budgets and stakes are plain per-pool balances | N/A |
| Operator posts a bad root | Yes | Challenge window (60 seconds to 7 days, set per pool) with company veto (two per pool); root total cannot decrease; leaf lists published | `test_veto_companyCanRejectWithinWindow`, `test_veto_afterWindowReverts`, `test_claim_duringChallengeWindowReverts`, `test_postRoot_totalCannotDecrease` |
| Operator goes offline | Partly | Recording an expert's right check answers needs the check-answer salt, which only the company and the operator hold, so an expert cannot defend themselves on chain; like root posting, this relies on the operator staying live. If it stops, no new slash or root can happen, and stakes and the unused budget return after `closesAt` | Known limit |
| Funds stuck | Yes | Stakes are withdrawable after `closesAt` (`endTime + challengeWindow`, later only after a veto); unassigned budget returns to the company through closePool; topUp rejects closed pools | `test_withdrawStake_onlyAfterEndAndWindow`, `test_closePool_refundsUnassignedBudgetOnly`, `test_topUp_revertsOnZeroUnknownOrClosed` |
| GitHub account takeover or open redirect in OAuth | Yes | The OAuth state is random, one-time, expires in 10 minutes and must come back to the browser that started it (cookie); the verified account is attached only by a wallet-signed profile save from that browser, through a one-time ticket; the return path must be a same-site path; no GitHub token is stored | `web/scripts/github-link.ts` (16 checks: state cookie, reused state, cancel, open redirect, one-time ticket, one GitHub account per wallet, unlink) and `web/scripts/orcid-link.ts` (15 checks, same cases for ORCID) |
| Secrets in task data | Yes | Redaction runs in the company's browser before upload; check answers are never returned by the API | e2e: "tasks API hides honeypots" |

**Static analysis:** Slither 0.11.6 on 5 Dec 2026 (`slither . --filter-paths "lib/|test/|script/"`, 102 detectors): 11 results, none high or medium, no source change needed.

| Detector | Results | Assessment |
|---|---|---|
| `timestamp` | 9 functions | Intended: pool end, challenge windows and `closesAt` are time-based. Windows are at least 60 seconds, and block timestamps on Avalanche can drift only a few seconds, so this cannot move a deadline in a way that matters |
| `uninitialized-local` | `_dec`: `len` | False positive: `len` is meant to start at 0 (Solidity's default) and counts the digits |
| `unindexed-event-address` | `FeeUpdated` | Informational: an admin event that is rare and needs no filtering by address |

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | Solidity 0.8.28, Foundry, OpenZeppelin 5.7 | Audited primitives (MerkleProof, SafeERC20, ReentrancyGuard, AccessControl); fast fuzz testing |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, wagmi 3, viem 2, TanStack Query | One codebase for pages and API; typed contract calls |
| Backend / indexing | Next.js route handlers on Cloudflare Workers (@opennextjs/cloudflare), Cloudflare D1 | Public deploy with a real database and secrets and no server to run; chain state is read directly, no indexer |
| Oracles / data | N/A | Everything is in USDC; no price data needed |
| AI / ML | DeepSeek (`deepseek/deepseek-v4.1-flash` via OpenRouter), Claude as an MCP client, MCP TypeScript SDK | Cheap, fast chat for the assistant; MCP so Claude and other agents can draft projects and read Kalibra |
| Blockchain | Avalanche Fuji C-Chain, Circle USDC, Snowtrace (Routescan) verification | Stablecoin payments with fast finality and low fees |

## 10. AI and agents

- **Model(s) and provider:** "Kalibra AI", the project assistant on **Post a project**, runs DeepSeek's flash model through OpenRouter (`deepseek/deepseek-v4.1-flash`, key `OPENROUTER_API_KEY`), or through DeepSeek's own API (`deepseek-flash`, key `DEEPSEEK_API_KEY`) when that key is set instead. Claude drafts whole projects as an MCP client of Kalibra (below), on the user's own Claude account, so Kalibra holds no Anthropic key. The assistant runs server-side only when its key is set as a Worker secret; without one it returns 503 and the manual form still works. On the live site it is on.
- **What the AI decides on its own:** it only drafts. It proposes the listing, tasks, check tasks with their correct answers, a budget, the pay style (per answer or hourly) and a qualification test. A human reviews and edits every task, then funds the project with their own wallet. The AI never signs, stakes, settles or pays.
- **Tools / onchain actions available to the agent:** none onchain. Kalibra is also a remote MCP server at `/api/mcp` (Streamable HTTP, stateless), so Claude, ChatGPT, Gemini or any MCP client can call five tools: `kalibra_overview`, `list_projects`, `get_project`, `get_expert_summary` (read-only) and `create_project_draft`, which stores a draft for 7 days and returns a review link. Funding, staking, answering and claiming always happen in the browser wallet.
- **Agent loop:** none of our own. The assistant answers one chat message at a time; MCP clients run their own loop.
- **Guardrails:** model output is parsed and clamped on the server (1-20 tasks, 1-5 check tasks, field lengths, numeric ranges); response sides and task order are shuffled server-side so a check task's answer or position gives nothing away; generated text goes through the same browser redaction before upload; funding is blocked while any wizard step is invalid; per-IP and per-wallet daily limits on every AI and MCP endpoint. Messages typed into the assistant are sent to OpenRouter (DeepSeek), and task briefs to Anthropic, which the UI states.

## 11. Getting started

**Prerequisites:** Node.js 22+, pnpm 10, Foundry, and a wallet with Fuji test AVAX from https://build.avax.network/console/primary-network/faucet. A Cloudflare account only if you deploy the web app.

```bash
git clone https://github.com/justbiar/kalibra
cd kalibra
cp .env.example .env   # then add your own keys

# contracts
cd contracts
forge install --no-git foundry-rs/forge-std@v1.17.0 OpenZeppelin/openzeppelin-contracts@v5.7.0
forge test
forge script script/Deploy.s.sol --rpc-url fuji --broadcast   # only to deploy your own

# web app (in dev it reads PRIVATE_KEY and the AI keys from ../.env)
cd ../web
pnpm install
pnpm dev            # http://localhost:3000
pnpm run deploy     # Cloudflare Workers; set secrets with: npx wrangler secret put <NAME>
pnpm run deploy:demo  # the demo site (wrangler env "demo", own D1, demo pool and Demo USDC)
```

**Environment variables:** variable names and what they are for. Values stay in your own `.env`, which is never committed.

| Variable | Required | What it is for |
|---|---|---|
| `FUJI_RPC_URL` | Yes | Fuji RPC endpoint |
| `PRIVATE_KEY` | Only to deploy, and as the operator key in local dev | Fuji-only deployer key; the web app uses it as `OPERATOR_PRIVATE_KEY` in dev |
| `USDC_ADDRESS`, `OPERATOR_ADDRESS`, `TREASURY_ADDRESS`, `FEE_BPS` | Only to deploy | Constructor arguments of KalibraPool |
| `OPERATOR_PRIVATE_KEY` | Yes for settlement (Worker secret) | Wallet with OPERATOR_ROLE that posts roots; it also submits slash proofs, which anyone could submit |
| `OPERATOR_API_SECRET` | No | Lets a cron call settle with a bearer token |
| `NEXT_PUBLIC_FUJI_RPC_URL`, `NEXT_PUBLIC_POOL_ADDRESS`, `NEXT_PUBLIC_USDC_ADDRESS` | Yes (web) | Public chain config, set in `web/wrangler.jsonc` |
| `OPENROUTER_API_KEY` | No | Kalibra AI assistant through OpenRouter |
| `DEEPSEEK_API_KEY` | No | Kalibra AI assistant through DeepSeek's own API (alternative) |
| `ANTHROPIC_API_KEY` | No | Older Claude task generator route (`/api/generate-tasks`); not used by the UI, Claude connects over MCP instead |
| `NEXT_PUBLIC_DEMO_MODE`, `NEXT_PUBLIC_DEMO_URL` | No | `1` builds the demo site (burner wallets, faucet); the URL makes the main site link to it |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | No | GitHub OAuth App for profile verification; callback URL `https://<your-site>/api/github/callback` |
| `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET` | No | ORCID Public API client (orcid.org Developer Tools) for researcher verification; redirect URI `https://<your-site>/api/orcid/callback` |

**Tests:** `cd contracts && forge test` runs 35 tests: every function that moves funds, their failure paths, access control, slashing by proof (wrong signer, other pool, forged check answer, correct answer, double slash), the veto limit, and two fuzz tests for solvency and claim ownership. `web/scripts/e2e.ts` runs the backend and contract flow on a local anvil chain (upload, stake, answer, settle with a slash, challenge window, claim, veto); its header explains the setup.

## 12. Project structure

```text
.
├── contracts/            Foundry project
│   ├── src/              KalibraPool.sol, MockUSDC.sol (tests and local runs only)
│   ├── test/             KalibraPool.t.sol
│   ├── script/           Deploy.s.sol
│   └── broadcast/        Fuji deploy record
├── web/                  Next.js app, deployed to Cloudflare Workers
│   ├── src/app/(marketing)/   landing page
│   ├── src/app/(app)/         explore, work, earnings, profile, company pages
│   ├── src/app/api/           pools, tasks, answers, settle, payouts, assistant, generate-tasks, drafts, mcp
│   ├── src/server/            chain access, settlement, store, AI providers, MCP server
│   ├── src/lib/               ABI, signing, browser redaction, hooks
│   └── scripts/e2e.ts         end-to-end test against a local chain
├── hackathon.json        facts for the jury and the judge tool
├── scripts/              check-submission.mjs
└── docs/                 example files from the template
```

## 13. What works, what does not

| Feature | Status | Notes |
|---|---|---|
| KalibraPool on Fuji (escrow, stake, check answers on chain, slash by the contract's rule, Merkle claim, limited veto, close) | ✅ Working | v3 deployed and verified; 39 Foundry tests; live end-to-end run 28/28 on Fuji and on Kalibra L1 |
| Live web app with wallet flows | ✅ Working | All pages live; the full flow is recorded on Fuji through the demo site (section 3.2) |
| Settlement (grading, slashing by proof, root posting, re-grading after a veto, triggered by the company or any staked expert) | ✅ Working | e2e script passes on a local chain, on the demo site (Fuji) and on Kalibra L1; also tested by hand in the browser on the demo site |
| Browser redaction of secrets and personal data | ✅ Working | Regex rules plus an entropy pass, before upload |
| Kalibra AI project assistant | ✅ Working | Live through OpenRouter |
| Claude over MCP | ✅ Working | Claude (or any MCP client) adds `/api/mcp` as a custom connector and calls `create_project_draft`, which now also takes the pay style and a qualification test; the review link opens the project form filled in. Tested live on 5 Dec: an hourly draft with a 3-question test opened correctly. The project form shows the connector URL. The older API-key generator route stays in the code but is not used |
| MCP server (`/api/mcp`) | ✅ Working | Live; five tools |
| Demo transactions on Fuji | ✅ Yes | Full v2 flow recorded on the demo deployment with Demo USDC; the main site's v2 pool holds three sample projects funded with Circle USDC (section 3.2) |
| Demo site without a wallet | ✅ Working | Burner wallets in the browser, faucet for gas and Demo USDC, ready expert profile, prefilled project form, three sample projects; tested end to end |
| Who can join a project (open, verified GitHub, verified ORCID) | ✅ Working | Chosen by the company when posting; enforced by the API when answers are submitted and by the apply panel before staking. The contract does not know the rule, so an unverified wallet can still stake directly on chain, but its answers are refused (its stake is returned after the project ends) |
| GitHub verification on expert profiles | ✅ Working | Live; tested with a real sign-in on the live site and a scripted run of the failure paths |
| ORCID verification on expert profiles | ✅ Working | Live; tested with a real ORCID sign-in on the live site and a scripted run of the failure paths. It uses ORCID's Public API, which is licensed for non-commercial use; a commercial launch needs ORCID's Member API |
| Qualification test before staking | ✅ Working | Multiple choice, 3 to 10 questions, 80% to pass, unpaid; written by Kalibra AI or by hand, or added later to a listed pool by its company; answers are refused until the expert passes. Tested end to end on the live demo site with `web/scripts/e2e-quiz-hourly.ts` (served without answers, answers refused before passing, failed try locks a retry, passing unlocks work) |
| Hourly pay | ✅ Working | Per hour of active time, capped at 10 minutes per answer, through the same cumulative earnings tree (no contract change). An earlier live test (before the server clock existed) paid exactly 2.4 USDC for 16 claimed minutes at 9 USDC per hour. Active time is measured in the browser, so the server now bounds each batch by the real time its own clock saw pass and records the chain blocks at both ends: an expert can no longer claim more time than passed, but can still claim time they spent idle with the tab open, up to the 10 minute cap per answer. Check tasks and the accuracy rule still apply. Rerun live on the demo site (pool #9, `web/scripts/e2e-quiz-hourly.ts`, 12/12 pass): after about 20 seconds the browser claimed 26 minutes, the server cut the batch to the real time, and the company export shows blocks 62137290 to 62137299 (9 Fuji blocks, about 18 seconds) as the window. The cut answers that fell under 3 seconds were not paid; the one left paid 0.0395 USDC. A browser extension that verifies time in a company's own tool is a next step |
| Answer export for companies | ✅ Working | The company wallet signs once and downloads every answer of its project as CSV or JSON, with the inputs of each payout. Checked live on the demo site: the company got 4 rows, any other wallet gets 403 |
| Company domain verification | ✅ Working | The company wallet signs a request; the server finds `kalibra-verify=<wallet>` in the domain's DNS TXT record (DNS-over-HTTPS) or at `https://<domain>/.well-known/kalibra.txt`, and every project from that wallet shows the domain. A deployment reads its own host's file from its static assets, because a Worker cannot fetch its own `workers.dev` host. Live: the operator wallet is verified on all three sites (the sample projects show ✓ and the site's host) |
| Further expert identity (zkTLS for degrees and employers, work email) | ❌ Not started | Name, headline and skills are self-declared |
| Data set sales to agents (x402) with royalties | ❌ Not started | `topUp` already accepts revenue into a pool |
| Kalibra L1 (own Avalanche L1) | ✅ Working | Chain 288960 on Fuji, KALI gas, KalibraPool deployed; the full flow (createPool, stake, answers, settle, claim) recorded on it through https://kalibra-l1.selfbiar.workers.dev (section 3.2). Runs on one Ava Labs managed testnet node. Its explorer is the RPC-backed page built into the app, because the Avalanche Explorer does not index it yet |
| ICTT bridge for Circle USDC (C-Chain to Kalibra L1) | 🟡 Partial | Both sides deployed and the registration message sent over ICM; no relayer has delivered it yet. The Builder Console's managed relayer fails to start (`Unexpected token '<'`, retried on 5 Dec), Glacier's signature aggregator returns 500, the managed node has no `warp_*` API, and a self-built signature aggregator cannot reach the managed validator over P2P. The L1 pool uses Demo USDC until then |
| Private earnings with eERC | ❌ Not started | Roadmap. It also has to fit the promise that payouts are publicly checkable, so it is an option for experts, not the default |

The main site mocks nothing: it uses Circle's USDC. The L1 site (https://kalibra-l1.selfbiar.workers.dev) uses the same demo setup on Kalibra L1: burner wallets and Demo USDC (`MockUSDC` at `0x03e9…661E` on the L1), because the ICTT bridge for Circle USDC is not connected yet; the KALI gas it hands out is the L1's real native token. The demo site (https://kalibra-demo.selfbiar.workers.dev) is the one mocked part: it uses Demo USDC, a `MockUSDC` with open mint, so visitors can try the product without test USDC; its pool contract is the same KalibraPool code. Its burner wallets are real Fuji accounts whose keys live in the visitor's browser. On the demo site the GitHub and ORCID checks are also mocked: **Verify (demo)** links a simulated account without any sign-in, and the profile marks it "Simulated (demo)". The main site only accepts real GitHub and ORCID OAuth.

**Known limitations:** payouts are graded off-chain, so the operator is trusted to post a fair root within the limits in section 8.1 (slashing is proven onchain and needs no trust); the company could commit a wrong check answer, which would show onchain the first time it is used to slash; an A/B check task can be guessed half the time, so a project needs several of them; an expert who sees one of their answers marked as a wrong check learns that task was a check (a slash reveals it onchain anyway), so check tasks should not be reused across projects; apart from an optional GitHub account and ORCID iD, expert skills are self-declared; check tasks and active time are the only quality signals; one operator wallet settles every pool.

**Next steps:** deeper expert verification (zkTLS for degrees and employers, GitHub activity in the expert's skill areas); company claims beyond the domain (funding, revenue) proven with zkTLS; multisig or optimistic-oracle root posting; private earnings with eERC; selling finished data sets to AI agents with royalties to contributors; a pilot with one AI lab and 20 experts. Needs: a design-partner lab, an audit, and time.

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Biar | Solo builder: mechanism design, contracts, frontend, backend | [@justbiar](https://github.com/justbiar) | Through GitHub |

**After the hackathon:** yes. I work as an expert on AI training platforms such as Outlier, which is a regular source of income for me, and want to keep building Kalibra part time, starting with a pilot.

## 15. Anything else

- **Founder-market fit:** I work as an expert on AI training platforms (Outlier, DataAnnotation, Mercor) and earn a regular income from this work, so I know the expert side of this market first-hand.
- **Why stake works here:** a ban costs a cheater nothing because they sign up again; a slashed stake costs them money every time.
- **Why the company has a veto but cannot take the money:** the veto only blocks a pending root, at most twice per project; the budget stays in escrow, the deadline moves so a corrected root can still be posted, the vetoed work is graded again, and earnings that are already final are never reduced.

## 16. License

MIT, see [LICENSE](LICENSE).

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
