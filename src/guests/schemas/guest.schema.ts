import { z } from 'zod';

const guestFields = {
  firstName: z.string().trim().min(1).max(100).nullable().optional(),
  lastName: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  phoneNumber: z.string().trim().min(1).max(32),
  marketingConsent: z.boolean().nullable().optional(),
  address: z.string().trim().nullable().optional(),
  checkInDate: z.iso
    .date()
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .nullable()
    .optional(),
  checkOutDate: z.iso
    .date()
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .nullable()
    .optional(),
  roomNumber: z.int().nullable().optional(),
  floorNumber: z.int().nullable().optional(),
};

export const createGuestSchema = z
  .object({
    ...guestFields,
    marketingConsent: z.boolean().nullable().default(false),
  })
  .refine(
    (guest) =>
      guest.checkInDate == null ||
      guest.checkOutDate == null ||
      guest.checkOutDate > guest.checkInDate,
    {
      message: 'Check-out date must be after check-in date',
      path: ['checkOutDate'],
    },
  );
export type CreateGuestDTO = z.infer<typeof createGuestSchema>;

export const bulkCreateGuestsSchema = z.object({
  guests: z.array(createGuestSchema).min(1).max(500),
});
export type BulkCreateGuestsDTO = z.infer<typeof bulkCreateGuestsSchema>;

export const bulkDeleteGuestsSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(500),
});
export type BulkDeleteGuestsDTO = z.infer<typeof bulkDeleteGuestsSchema>;

export const updateGuestSchema = z
  .object({
    firstName: guestFields.firstName,
    lastName: guestFields.lastName,
    email: guestFields.email,
    phoneNumber: guestFields.phoneNumber.optional(),
    marketingConsent: guestFields.marketingConsent,
    address: guestFields.address,
    checkInDate: guestFields.checkInDate,
    checkOutDate: guestFields.checkOutDate,
    roomNumber: guestFields.roomNumber,
    floorNumber: guestFields.floorNumber,
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    {
      message: 'At least one guest field must be provided',
    },
  )
  .refine(
    (input) =>
      input.checkInDate == null ||
      input.checkOutDate == null ||
      input.checkOutDate > input.checkInDate,
    {
      message: 'Check-out date must be after check-in date',
      path: ['checkOutDate'],
    },
  );
export type UpdateGuestDTO = z.infer<typeof updateGuestSchema>;

export const guestIdParamSchema = z.object({ id: z.uuid() });
export type GuestIdParamDTO = z.infer<typeof guestIdParamSchema>;
