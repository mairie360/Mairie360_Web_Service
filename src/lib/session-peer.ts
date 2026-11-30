export const sessionPeer = {
  loginUrl: () => process.env.LOGIN_FRONT_URL?.trim() ?? '',
  frontUrl: () => process.env.MAIRIE360_FRONT_URL?.trim() ?? '',
};
