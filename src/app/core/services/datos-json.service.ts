import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay, tap } from 'rxjs';

/**
 * Archivos de datos (public/data/…) que usan varias vistas: cada uno se pide e interpreta una sola vez por visita.
 * El plan, el pueblo, el organigrama, la ficha, la portada y el mapa 3D leen algunos de los mismos archivos.
 * Si la petición falla se olvida, para que la próxima vista lo vuelva a intentar.
 * Los datos se comparten entre vistas: ninguna debe modificarlos.
 */
@Injectable({ providedIn: 'root' })
export class DatosJsonService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Observable<unknown>>();

  obtener<T>(url: string): Observable<T> {
    // 'data/x.json' y '/data/x.json' son el mismo archivo (los archivos viven en la raíz: <base href="/">, aunque las rutas vayan bajo /girardota)
    const clave = url.replace(/^\/+/, '');
    let o = this.cache.get(clave) as Observable<T> | undefined;
    if (!o) {
      o = this.http.get<T>(url).pipe(
        tap({ error: () => this.cache.delete(clave) }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(clave, o);
    }
    return o;
  }
}
