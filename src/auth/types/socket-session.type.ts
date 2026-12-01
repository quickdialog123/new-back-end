export type SocketSession = {
  userId: string;
  sessionId: string;
  familyId: string;
  hotelId: string;
  expiresAt: number;
};

export type SocketRevocation = {
  scope: 'session' | 'family' | 'user';
  id: string;
};
