// Set read-only mode before loading the deployment entry point. Opt-in is never changed.
process.env.QIE_TESTNET_DIAGNOSTIC = 'true';
await import('./deploy-testnet.ts');
