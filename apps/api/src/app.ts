import express, { type ErrorRequestHandler } from 'express';
import type { BlockchainService } from './blockchain/service.js';
import { ApiError } from './errors.js';
import type { InvoiceService } from './invoices/service.js';
import { invoiceRoutes } from './invoices/routes.js';
import { fileURLToPath } from 'node:url';
import {ApiSecurity,type SecurityOptions} from './security.js';
import type {ReadinessProbe} from './readiness.js';

export function createApp(blockchain: BlockchainService, invoices?: InvoiceService, botToken?: string, options:SecurityOptions={},readiness?:ReadinessProbe,rpcSession?:<T>(work:()=>Promise<T>)=>Promise<T>) {
  const app = express();
  const security=new ApiSecurity(options);
  security.rpcSession=rpcSession;
  app.set('trust proxy',security.trust.length?security.trust:false);
  app.use(security.middleware);
  app.disable('x-powered-by');
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  if (invoices) {
    app.use('/wallet', (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff'); next();
    }, express.static(fileURLToPath(new URL('../../web/dist', import.meta.url))));
    app.use(invoiceRoutes(invoices, botToken,security));
  }

  // Existing network/balance routes remain read-only; invoice JSON routes are handled above.
  app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return next(new ApiError(405, 'METHOD_NOT_ALLOWED', 'Only read-only GET requests are supported.'));
    }
    if (req.originalUrl.includes('?') || req.headers['transfer-encoding'] !== undefined ||
        (req.headers['content-length'] !== undefined && req.headers['content-length'] !== '0')) {
      return next(new ApiError(400, 'UNSUPPORTED_INPUT', 'Query parameters and request bodies are not accepted.'));
    }
    next();
  });

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'qie-agentpay-api' }));
  app.get('/ready',async(_req,res)=>{const ready=readiness?await readiness.ready():false;res.status(ready?200:503).json(ready?{status:'ready'}:{error:{code:'NOT_READY',message:'Service is not ready.'}});});
  app.get('/api/network', security.endpoint(()=>blockchain.network()));
  app.get('/api/wallet/:address/balance', security.endpoint(req=>blockchain.balance(req.params.address as string)));
  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found.')));

  const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
    const bodyError = error && typeof error === 'object' && 'type' in error && ['entity.parse.failed', 'entity.too.large'].includes(String(error.type));
    const safeError = error instanceof ApiError ? error
      : bodyError ? new ApiError(400, 'INVALID_JSON', 'Invalid JSON body or body too large.')
      : error instanceof URIError ? new ApiError(400, 'INVALID_PATH', 'Request path is malformed.')
      : new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
    if(safeError.status>=500){
      const originalCode=error&&typeof error==='object'&&'code'in error?error.code:undefined;
      const localCode=typeof originalCode==='string'&&['ERR_SQLITE_ERROR','SQLITE_BUSY','SQLITE_LOCKED','BAD_DATA','INVALID_ARGUMENT'].includes(originalCode)?originalCode:undefined;
      console.error(JSON.stringify({event:'api_request_failed',operation:req.path.startsWith('/api/invoices/')?'invoice':req.path.startsWith('/internal/notifications')?'notifications':'api',code:safeError.code,status:safeError.status,...(localCode?{localCode}:{}),at:new Date().toISOString()}));
    }
    if(safeError.status===429&&!res.hasHeader('Retry-After'))res.setHeader('Retry-After','60');
    if(safeError.status===503)res.setHeader('Retry-After','2');
    res.status(safeError.status).json({ error: { code: safeError.code, message: safeError.message } });
  };
  app.use(errorHandler);
  return app;
}
