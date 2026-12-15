import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient;

  constructor() {
    this.client = createClient(
      environment.supabaseUrl,
      environment.supabaseAnonKey,
      {
        auth: {
          // Sin opción `lock`: desde auth-js 2.107 el cliente coordina la renovación del token sin
          // navigator.locks (ya no sale "lock was released because another request stole it"),
          // y la opción quedó obsoleta: avisaba en consola y desaparece en v3.
          persistSession:     true,
          detectSessionInUrl: true,
        },
      }
    );
  }

  from(table: string) {
    return this.client.from(table);
  }

  get auth() {
    return this.client.auth;
  }

  get storage() {
    return this.client.storage;
  }

  get functions() {
    return this.client.functions;
  }

  rpc(fn: string, params?: Record<string, unknown>) {
    return this.client.rpc(fn, params);
  }
}