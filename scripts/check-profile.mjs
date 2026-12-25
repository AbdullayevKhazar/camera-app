import { env } from 'node:process';

const internal = env.EAS_BUILD_PROFILE === 'testflight-internal';
if (
  internal
    ? env.FRAME_INTERNAL_PRO !== '1' || env.EAS_BUILD_PLATFORM !== 'ios'
    : env.FRAME_INTERNAL_PRO !== undefined
) {
  throw new Error('FRAME_INTERNAL_PRO is reserved for the iOS testflight-internal profile.');
}
