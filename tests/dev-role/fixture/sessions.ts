// No persistence, network, encrypted credential, real JWT, or upstream key.
export const sessionService = {
  async resolve(id: string, tokenId: string, _fresh: boolean) {
    if (id !== '00000000-0000-4000-8000-000000000123' || tokenId !== 'synthetic-token-id') return null;
    return { id, key: 'synthetic-not-a-torn-key', auth: {
      id: 123, name: 'Synthetic Commander', factionId: 55523, position: 'Commander',
    } };
  },
};
