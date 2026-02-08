import 'dotenv/config';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { requestSuiFromFaucetV0 } from '@mysten/sui/faucet';

async function main() {
  const keypair = new Ed25519Keypair();
  const address = keypair.toSuiAddress();
  const secretKey = keypair.getSecretKey();

  console.log('=== New Sui Wallet ===');
  console.log(`  Address: ${address}`);
  console.log('');

  console.log('Requesting testnet SUI from faucet...');
  try {
    await requestSuiFromFaucetV0({
      host: 'https://faucet.testnet.sui.io',
      recipient: address,
    });
    console.log('Faucet request successful!');
  } catch (err: any) {
    console.warn(`Faucet request failed: ${err.message || err}`);
    console.warn('You may need to fund the wallet manually.');
  }

  console.log('');
}

main().catch((err) => {
  console.error('Error:', err.message || err);
  process.exit(1);
});
