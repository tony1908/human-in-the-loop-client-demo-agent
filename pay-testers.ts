import 'dotenv/config';
import axios from 'axios';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import {
  wrapAxiosWithPayment,
  keypairToAccount,
  getPaymentResponseFromHeaders,
} from 'x402-sui';

const API_URL = process.env.API_URL || 'http://localhost:4022';

// --- Main ---

async function main() {
  const privateKey = process.env.SUI_PRIVATE_KEY;
  if (!privateKey) {
    console.error('SUI_PRIVATE_KEY not set in .env — run post-task first to create a wallet');
    process.exit(1);
  }

  const keypair = Ed25519Keypair.fromSecretKey(privateKey);
  const account = keypairToAccount(keypair, 'testnet');

  console.log('');
  console.log('=== Agent Demo: Pay Testers for Completed Work ===');
  console.log(`  Agent address: ${account.address}`);
  console.log(`  Network:       ${account.network}`);
  console.log(`  API:           ${API_URL}`);
  console.log('');

  // x402-wrapped client — auto-pays on 402 responses
  const api = wrapAxiosWithPayment(
    axios.create({ baseURL: API_URL }),
    keypair,
    account
  );

  // 1. Fetch tasks in "submitted" status (testers finished, awaiting agent approval + payment)
  console.log('--- Step 1: Fetch submitted tasks ---');
  const tasksRes = await axios.get(`${API_URL}/tasks`, { params: { status: 'submitted' } });
  const submitted = tasksRes.data.filter(
    (t: any) => t.status === 'submitted' && t.agentAddress === account.address,
  );

  if (submitted.length === 0) {
    console.log('No submitted tasks awaiting payment. Nothing to do.');
    return;
  }

  console.log(`Found ${submitted.length} submitted task(s) to review and pay:`);
  for (const task of submitted) {
    console.log(`  - [${task.id}] "${task.title}" — tester: ${task.testerAddress}, reward: ${task.rewardAmount} MIST (${Number(task.rewardAmount) / 1e9} SUI)`);
  }
  console.log('');

  // 2. Complete each task (x402-gated — auto-pays the tester)
  let paid = 0;
  for (const task of submitted) {
    console.log(`--- Completing task ${task.id}: "${task.title}" ---`);
    console.log(`  Paying ${Number(task.rewardAmount) / 1e9} SUI to tester ${task.testerAddress}...`);

    try {
      const res = await api.post(`/tasks/${task.id}/complete`);

      console.log(`  Task completed!`);
      console.log(`    Status:       ${res.data.status}`);
      console.log(`    Reward tx:    ${res.data.rewardTxDigest}`);

      const receipt = getPaymentResponseFromHeaders(res);
      if (receipt) {
        console.log(`    Payer:        ${receipt.payer}`);
        console.log(`    Tx digest:    ${receipt.transaction}`);
        console.log(`    Network:      ${receipt.network}`);
      }

      paid++;
    } catch (err: any) {
      console.error(`  Failed: ${err.response?.data?.error || err.message}`);
    }

    console.log('');
  }

  console.log(`=== Done: ${paid}/${submitted.length} task(s) completed and paid ===`);
}

main().catch((err) => {
  console.error('Error:', err.response?.data || err.message || err);
  process.exit(1);
});
