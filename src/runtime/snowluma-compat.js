// OneBot text in array form is accepted by both the legacy client and engine-bot.
export function text(value = '') {
  return [{ type: 'text', data: { text: value } }];
}

// Resolving the SDK is part of using the legacy transport, not importing the bridge.
export async function createLegacySnowLumaClient(options) {
  const { SnowLumaWebSocketClient } = await import('@snowluma/sdk');
  return new SnowLumaWebSocketClient(options);
}
