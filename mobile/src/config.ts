import Constants from "expo-constants";

export const API_BASE: string = process.env.EXPO_PUBLIC_API_BASE || ((Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? "https://stackwell-delta.vercel.app");
