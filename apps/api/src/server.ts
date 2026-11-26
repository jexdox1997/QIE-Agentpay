import 'dotenv/config';
import { createApp } from './app.js';
import { ReadRpcClient } from './blockchain/rpc.js';
import { BlockchainService } from './blockchain/service.js';
import { loadConfig } from './config.js';
import { FetchRequest, JsonRpcProvider } from 'ethers';
import { InvoiceChain } from './invoices/chain.js';
import { InvoiceStore } from './invoices/store.js';
import { InvoiceService } from './invoices/service.js';
import { localCompatibilityEnabled } from './invoices/local-compatibility.js';

const config = loadConfig();
const blockchain = new BlockchainService(new ReadRpcClient(config.QIE_RPC_URL), config.RPC_TIMEOUT_MS, config.CHAIN_ID);
const rpc = new FetchRequest(config.QIE_RPC_URL); rpc.timeout = config.RPC_TIMEOUT_MS;
const provider = new JsonRpcProvider(rpc, config.CHAIN_ID, { staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1 });
const store = config.CONTRACT_ADDRESS ? new InvoiceStore(config.INVOICE_DB_PATH) : undefined;
const invoices = config.CONTRACT_ADDRESS && store ? new InvoiceService(new InvoiceChain(provider, config.CHAIN_ID,
  config.CONTRACT_ADDRESS, config.CONTRACT_START_BLOCK, config.INVOICE_CONFIRMATIONS), store, new URL(config.WEB_ORIGIN).origin,
  localCompatibilityEnabled(config.CHAIN_ID,config.QIE_RPC_URL,config.WEB_ORIGIN,config.HOST)) : undefined;
const server = createApp(blockchain, invoices, config.BOT_API_TOKEN).listen(config.PORT, config.HOST, () => {
  console.log(`QIE AgentPay API listening on http://${config.HOST}:${config.PORT}`);
});
server.requestTimeout = 10000;
server.headersTimeout = 10000;
server.on('error', () => {
  console.error('API failed to listen. Check HOST, PORT, and whether the port is available.');
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => { provider.destroy(); store?.close(); });
    const deadline = setTimeout(() => server.closeAllConnections(), config.RPC_TIMEOUT_MS + 1000);
    deadline.unref();
  });
}
