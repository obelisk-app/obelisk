// Preserve the original storage identifiers for existing sealed preferences.
export const ACCOUNT_DATA_DB = 'obelisk-concord';
export const ACCOUNT_DATA_STORE = 'sealed';
export const ACCOUNT_DATA_VAULT_PREFIX = 'concord-key:';
export const ACCOUNT_DATA_DEFAULT_RELAYS = [
  'wss://relay.dreamith.to',
  'wss://relay.ditto.pub',
  'wss://asia.vectorapp.io/nostr',
] as const;
