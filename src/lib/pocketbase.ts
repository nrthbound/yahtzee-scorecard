import PocketBase from 'pocketbase';

const pocketbaseUrl = import.meta.env.VITE_POCKETBASE_URL;

if (!pocketbaseUrl) {
  throw new Error('Missing VITE_POCKETBASE_URL environment variable');
}

export const pb = new PocketBase(pocketbaseUrl);

// The SDK cancels duplicate in-flight requests by default. The player list and
// realtime refreshes can legitimately overlap, so turn that off.
pb.autoCancellation(false);

export default pb;
