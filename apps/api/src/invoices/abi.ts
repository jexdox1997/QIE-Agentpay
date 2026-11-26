// Generated from the compiled QIEInvoicePayments artifact. Run contracts build to refresh.
export const contractAbi = [
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "expected",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "received",
        "type": "uint256"
      }
    ],
    "name": "IncorrectPayment",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidAmount",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidExpiration",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidInvoiceId",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidMerchant",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "InvoiceAlreadyExists",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "InvoiceAlreadyPaid",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "InvoiceExpired",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "InvoiceNotFound",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ReentrancyGuardReentrantCall",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "SettlementFailed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "UnauthorizedMerchant",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "merchant",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amountWei",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "expiresAt",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "createdAt",
        "type": "uint256"
      }
    ],
    "name": "InvoiceCreated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "merchant",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "payer",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amountWei",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "paidAt",
        "type": "uint256"
      }
    ],
    "name": "InvoicePaid",
    "type": "event"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "merchant",
        "type": "address"
      },
      {
        "internalType": "uint256",
        "name": "amountWei",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "expiresAt",
        "type": "uint256"
      }
    ],
    "name": "createInvoice",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "getInvoice",
    "outputs": [
      {
        "components": [
          {
            "internalType": "bytes32",
            "name": "invoiceId",
            "type": "bytes32"
          },
          {
            "internalType": "address",
            "name": "merchant",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "amountWei",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "expiresAt",
            "type": "uint256"
          },
          {
            "internalType": "address",
            "name": "payer",
            "type": "address"
          },
          {
            "internalType": "uint256",
            "name": "paidAt",
            "type": "uint256"
          },
          {
            "internalType": "enum QIEInvoicePayments.Status",
            "name": "status",
            "type": "uint8"
          }
        ],
        "internalType": "struct QIEInvoicePayments.Invoice",
        "name": "invoice",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "getInvoiceStatus",
    "outputs": [
      {
        "internalType": "enum QIEInvoicePayments.Status",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "invoiceId",
        "type": "bytes32"
      }
    ],
    "name": "payInvoice",
    "outputs": [],
    "stateMutability": "payable",
    "type": "function"
  }
] as const;
export const contractRuntimeHash = '0xc4acbf853a4c571cea869e202d143bda00c32c7089457e17c1ba78e69b62ad08';
