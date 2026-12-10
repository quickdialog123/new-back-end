const guestRequestProperties = {
  firstName: { type: 'string', example: 'Sam', nullable: true },
  lastName: { type: 'string', example: 'Guest', nullable: true },
  email: {
    type: 'string',
    format: 'email',
    example: 'sam@example.com',
    nullable: true,
  },
  phoneNumber: { type: 'string', example: '+1 555 010 0000' },
  marketingConsent: {
    type: 'boolean',
    default: false,
    example: false,
    nullable: true,
  },
  address: { type: 'string', example: '42 Example Street', nullable: true },
  checkInDate: {
    type: 'string',
    format: 'date',
    example: '2026-11-19',
    nullable: true,
  },
  checkOutDate: {
    type: 'string',
    format: 'date',
    example: '2026-11-20',
    nullable: true,
  },
  roomNumber: { type: 'integer', example: 101, nullable: true },
  floorNumber: { type: 'integer', example: 1, nullable: true },
};

export const createGuestRequestSwaggerSchema = {
  type: 'object',
  required: ['phoneNumber'],
  properties: guestRequestProperties,
};

export const updateGuestRequestSwaggerSchema = {
  type: 'object',
  minProperties: 1,
  properties: guestRequestProperties,
};

export const bulkCreateGuestsRequestSwaggerSchema = {
  type: 'object',
  required: ['guests'],
  properties: {
    guests: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: createGuestRequestSwaggerSchema,
    },
  },
};

export const bulkDeleteGuestsRequestSwaggerSchema = {
  type: 'object',
  required: ['ids'],
  properties: {
    ids: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      uniqueItems: true,
      items: { type: 'string', format: 'uuid' },
    },
  },
};

export const guestResponseSwaggerSchema = {
  type: 'object',
  required: [
    'id',
    'hotelId',
    'firstName',
    'lastName',
    'email',
    'phoneNumber',
    'marketingConsent',
    'address',
    'checkInDate',
    'checkOutDate',
    'roomNumber',
    'floorNumber',
    'status',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    hotelId: { type: 'string', format: 'uuid' },
    firstName: { type: 'string', nullable: true },
    lastName: { type: 'string', nullable: true },
    email: { type: 'string', format: 'email', nullable: true },
    phoneNumber: { type: 'string' },
    marketingConsent: { type: 'boolean', default: false, nullable: true },
    address: { type: 'string', nullable: true },
    checkInDate: { type: 'string', format: 'date-time', nullable: true },
    checkOutDate: { type: 'string', format: 'date-time', nullable: true },
    roomNumber: { type: 'integer', nullable: true },
    floorNumber: { type: 'integer', nullable: true },
    status: { type: 'string', enum: ['LEAD', 'BOOKED'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};
