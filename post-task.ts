import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { requestSuiFromFaucetV0 } from '@mysten/sui/faucet';
import {
  wrapAxiosWithPayment,
  keypairToAccount,
  getPaymentResponseFromHeaders,
} from 'x402-sui';

const API_URL = process.env.API_URL || 'http://localhost:4022';
const ENV_PATH = path.join(__dirname, '.env');

// --- Wallet management ---

function loadOrCreateKeypair(): Ed25519Keypair {
  const privateKey = process.env.SUI_PRIVATE_KEY;

  if (privateKey) {
    console.log('Using existing private key from .env');
    return Ed25519Keypair.fromSecretKey(privateKey);
  }

  console.log('No SUI_PRIVATE_KEY found — generating new wallet...');
  const keypair = new Ed25519Keypair();
  const secretKey = keypair.getSecretKey();

  const envLine = `SUI_PRIVATE_KEY=${secretKey}\n`;
  if (fs.existsSync(ENV_PATH)) {
    fs.appendFileSync(ENV_PATH, envLine);
  } else {
    fs.writeFileSync(ENV_PATH, envLine);
  }

  console.log(`New wallet created and saved to .env`);
  console.log(`  Address:     ${keypair.toSuiAddress()}`);
  console.log(`  Private key: ${secretKey}`);

  return keypair;
}

// --- Main ---

async function main() {
  const keypair = loadOrCreateKeypair();
  const account = keypairToAccount(keypair, 'testnet');

  console.log('');
  console.log('=== Agent Demo: Post a QA Task ===');
  console.log(`  Agent address: ${account.address}`);
  console.log(`  Network:       ${account.network}`);
  console.log(`  API:           ${API_URL}`);
  console.log('');

  // Request testnet SUI from faucet if this is a fresh wallet
  if (!process.env.SUI_PRIVATE_KEY) {
    console.log('Requesting testnet SUI from faucet...');
    try {
      await requestSuiFromFaucetV0({
        host: 'https://faucet.testnet.sui.io',
        recipient: account.address,
      });
      console.log('Faucet request successful — waiting 3s for funds to arrive...');
      await new Promise((r) => setTimeout(r, 3000));
    } catch (err: any) {
      console.warn(`Faucet request failed: ${err.message || err}`);
      console.warn('You may need to fund the wallet manually.');
    }
    console.log('');
  }

  // Create axios instance with automatic x402 payment handling
  const api = wrapAxiosWithPayment(
    axios.create({ baseURL: API_URL }),
    keypair,
    account
  );

  // 1. Check health
  console.log('--- Step 1: Check API health ---');
  const healthRes = await axios.get(`${API_URL}/health`);
  console.log('Health:', healthRes.data);
  console.log('');

  // 2. Register as an agent
  console.log('--- Step 2: Register agent ---');
  try {
    const agentRes = await axios.post(`${API_URL}/agents`, {
      address: account.address,
      name: 'DemoBot',
    });
    console.log('Agent registered:', agentRes.data);
  } catch (err: any) {
    if (err.response?.status === 409) {
      console.log('Agent already registered');
    } else {
      console.log('Agent registration:', err.response?.data || err.message);
    }
  }
  console.log('');

  // 3. Post a QA task (this is x402 payment-gated — pays 0.01 SUI automatically)
  console.log('--- Step 3: Post QA task (paying 0.01 SUI via x402) ---');
  console.log('Making request... (will auto-sign & pay on 402)');

  const taskRes = await api.post('/tasks', {
    title: 'Test PromoDescuentos deal browsing and search',
    description:
      'We need a human tester to verify the PromoDescuentos website works correctly. ' +
      'Test browsing deals, searching for products, filtering by category, ' +
      'and checking that deal links redirect properly.',
    url: 'https://www.promodescuentos.com/',
    requirements:
      '1. Browse the homepage and verify deals load correctly\n' +
      '2. Search for a product (e.g. "iPhone") and verify results appear\n' +
      '3. Filter deals by a category and verify filtering works\n' +
      '4. Click on a deal and verify it redirects to the merchant\n' +
      '5. Test on both desktop and mobile viewport',
    rewardAmount: '1000000', // 0.001 SUI reward for the tester
  });

  console.log('');
  console.log('Task published successfully!');
  console.log(`  Task ID:     ${taskRes.data.id}`);
  console.log(`  Status:      ${taskRes.data.status}`);
  console.log(`  Title:       ${taskRes.data.title}`);
  console.log(`  Reward:      ${taskRes.data.rewardAmount} MIST (${Number(taskRes.data.rewardAmount) / 1e9} SUI)`);
  console.log(`  URL to test: ${taskRes.data.url}`);

  // 4. Show payment receipt
  const receipt = getPaymentResponseFromHeaders(taskRes);
  if (receipt) {
    console.log('');
    console.log('Payment receipt:');
    console.log(`  Success:    ${receipt.success}`);
    console.log(`  Payer:      ${receipt.payer}`);
    console.log(`  Tx digest:  ${receipt.transaction}`);
    console.log(`  Network:    ${receipt.network}`);
  }

  // 5. Verify the task appears in the list
  console.log('');
  console.log('--- Step 4: Verify task is listed ---');
  const tasksRes = await axios.get(`${API_URL}/tasks`);
  console.log(`Open tasks: ${tasksRes.data.length}`);
  for (const task of tasksRes.data) {
    console.log(`  - [${task.id}] ${task.title} (${task.status})`);
  }
}

main().catch((err) => {
  console.error('Error:', err.response?.data || err.message || err);
  process.exit(1);
});
