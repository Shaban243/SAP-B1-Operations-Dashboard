/** Name shown in the app. Set VITE_APP_NAME in .env to change it. */
export const APP_NAME: string = import.meta.env.VITE_APP_NAME || 'SAP B1 Operations Dashboard';

export const APP_INITIALS = APP_NAME.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
