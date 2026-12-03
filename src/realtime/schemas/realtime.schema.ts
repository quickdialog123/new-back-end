import { z } from 'zod';

export const socketAuthSchema = z.object({
  token: z.string().min(1).max(4096),
});

export type SocketAuthDTO = z.infer<typeof socketAuthSchema>;
