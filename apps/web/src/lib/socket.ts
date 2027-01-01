import { io, Socket } from 'socket.io-client';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

let socketInstance: Socket | null = null;
let tokenProvider: (() => Promise<string | null>) | null = null;
let activeUserId: string | null = null;

export function setSocketTokenProvider(provider: () => Promise<string | null>, userId: string | null): void {
  tokenProvider = provider;
  if (activeUserId !== userId) {
    activeUserId = userId;
    if (socketInstance) socketInstance.disconnect().connect();
  }
}

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(API_BASE, {
      autoConnect: true,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      auth: async (callback) => {
        try {
          callback({ token: await tokenProvider?.() });
        } catch {
          callback({ token: null });
        }
      },
    });
  }
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
