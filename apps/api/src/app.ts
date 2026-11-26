import express, { type ErrorRequestHandler } from 'express';
import type { BlockchainService } from './blockchain/service.js';
import { ApiError } from './errors.js';
import type { InvoiceService } from './invoices/service.js';
import { invoiceRoutes } from './invoices/routes.js';
import { fileURLToPath } from 'node:url';

export function createApp(blockchain: BlockchainService, invoices?: InvoiceService, botToken?: string) {
  const app = express();
  app.disable('x-powered-by');
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  if (invoices) {
    app.use('/wallet', (_req, res, next) => {
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
      res.setHeader('X-Content-Type-Options', 'nosniff'); next();
    }, express.static(fileURLToPath(new URL('../../web/dist', import.meta.url))));
    app.use(invoiceRoutes(invoices, botToken));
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
  app.get('/api/network', async (_req, res) => res.json(await blockchain.network()));
  app.get('/api/wallet/:address/balance', async (req, res) => res.json(await blockchain.balance(req.params.address)));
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
    res.status(safeError.status).json({ error: { code: safeError.code, message: safeError.message } });
  };
  app.use(errorHandler);
  return app;
}
