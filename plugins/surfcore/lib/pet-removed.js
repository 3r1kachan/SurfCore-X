/** Structured response retained for clients calling the retired local pet API. */
export const PET_REMOVED = Object.freeze({
  ok: false,
  code: 'pet.removed',
  error: '桌宠栏目已移除（2026-12-11）',
  hint: '陪伴能力已并入 QQ：用「陪伴」页的「试一句」，或直接让它私聊你',
});

export function createRemovedPetApi() {
  return {
    prefix: '/dsh-surfcore/pet-api',
    async handle(_req, res) {
      res.statusCode = 410;
      res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(PET_REMOVED));
    },
    writeHostFile() {},
    hostFile: '',
  };
}
