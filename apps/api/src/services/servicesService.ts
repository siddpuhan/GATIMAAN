import { CreateServiceInput, UpdateServiceInput, ServiceDTO, REALTIME_EVENTS } from '@gatimaan/shared';
import { asc, eq } from 'drizzle-orm';
import { drizzleDb } from '../db/client.js';
import { services } from '../db/schema.js';
import { NotFoundError, ConflictError } from '../errors/appErrors.js';
import { eventBus } from '../events/eventBus.js';

export class ServicesService {
  async listServices(includeInactive = true): Promise<ServiceDTO[]> {
    const rows = includeInactive
      ? await drizzleDb.select().from(services).orderBy(asc(services.priority), asc(services.code))
      : await drizzleDb
          .select()
          .from(services)
          .where(eq(services.isActive, true))
          .orderBy(asc(services.priority), asc(services.code));

    return rows.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      description: s.description,
      prefix: s.prefix,
      avgDurationMinutes: s.avgDurationMinutes,
      priority: s.priority,
      isActive: s.isActive,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
  }

  async getServiceById(id: string): Promise<ServiceDTO> {
    const [service] = await drizzleDb
      .select()
      .from(services)
      .where(eq(services.id, id))
      .limit(1);

    if (!service) {
      throw new NotFoundError(`Service with ID '${id}' not found`);
    }

    return {
      id: service.id,
      code: service.code,
      name: service.name,
      description: service.description,
      prefix: service.prefix,
      avgDurationMinutes: service.avgDurationMinutes,
      priority: service.priority,
      isActive: service.isActive,
      createdAt: service.createdAt,
      updatedAt: service.updatedAt,
    };
  }

  async createService(data: CreateServiceInput): Promise<ServiceDTO> {
    const [existingCode] = await drizzleDb
      .select({ id: services.id })
      .from(services)
      .where(eq(services.code, data.code))
      .limit(1);

    if (existingCode) {
      throw new ConflictError(`Service with code '${data.code}' already exists`);
    }

    const now = new Date();
    const [service] = await drizzleDb
      .insert(services)
      .values({
        code: data.code,
        name: data.name,
        description: data.description ?? null,
        prefix: data.prefix,
        avgDurationMinutes: data.avgDurationMinutes ?? 15,
        priority: data.priority ?? 1,
        isActive: data.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const dto: ServiceDTO = {
      id: service.id,
      code: service.code,
      name: service.name,
      description: service.description,
      prefix: service.prefix,
      avgDurationMinutes: service.avgDurationMinutes,
      priority: service.priority,
      isActive: service.isActive,
      createdAt: service.createdAt,
      updatedAt: service.updatedAt,
    };

    eventBus.emit(REALTIME_EVENTS.SERVICE_UPDATED, {
      service: dto,
      action: 'CREATED',
    });

    return dto;
  }

  async updateService(id: string, data: UpdateServiceInput): Promise<ServiceDTO> {
    await this.getServiceById(id);

    if (data.code) {
      const [existing] = await drizzleDb
        .select({ id: services.id })
        .from(services)
        .where(eq(services.code, data.code))
        .limit(1);
      if (existing && existing.id !== id) {
        throw new ConflictError(`Service with code '${data.code}' already exists`);
      }
    }

    const [updated] = await drizzleDb
      .update(services)
      .set({
        ...(data.code !== undefined && { code: data.code }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.prefix !== undefined && { prefix: data.prefix }),
        ...(data.avgDurationMinutes !== undefined && { avgDurationMinutes: data.avgDurationMinutes }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        updatedAt: new Date(),
      })
      .where(eq(services.id, id))
      .returning();

    const dto: ServiceDTO = {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description,
      prefix: updated.prefix,
      avgDurationMinutes: updated.avgDurationMinutes,
      priority: updated.priority,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };

    eventBus.emit(REALTIME_EVENTS.SERVICE_UPDATED, {
      service: dto,
      action: 'UPDATED',
    });

    return dto;
  }

  async setServiceStatus(id: string, isActive: boolean): Promise<ServiceDTO> {
    await this.getServiceById(id);

    const [updated] = await drizzleDb
      .update(services)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(services.id, id))
      .returning();

    const dto: ServiceDTO = {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description,
      prefix: updated.prefix,
      avgDurationMinutes: updated.avgDurationMinutes,
      priority: updated.priority,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };

    eventBus.emit(REALTIME_EVENTS.SERVICE_UPDATED, {
      service: dto,
      action: 'STATUS_CHANGED',
    });

    return dto;
  }
}

export const servicesService = new ServicesService();
