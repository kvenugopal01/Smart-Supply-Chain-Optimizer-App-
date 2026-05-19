import {
  Component, OnInit, OnDestroy, AfterViewInit,
  ViewChild, ElementRef, ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../api.service';
import * as L from 'leaflet';

// ─── Fix Leaflet default marker icons (broken by Angular bundler) ────────────
const iconDefault = L.icon({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize:    [25, 41],
  iconAnchor:  [12, 41],
  popupAnchor: [1, -34],
  shadowSize:  [41, 41]
});
L.Marker.prototype.options.icon = iconDefault;

@Component({
  selector: 'app-optimization',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <!-- ─── Route Optimization ──────────────────────────────────────────── -->
    <div class="card" style="margin-bottom:20px;">
      <h3 style="margin-bottom:4px;">🧭 Route Optimization Engine</h3>
      <p style="color:#7f8c8d; font-size:0.85rem; margin-bottom:20px;">
        Select an order and two hubs — get real-world driving routes via OSRM
      </p>

      <div *ngIf="errorMessage" class="alert alert-danger">{{ errorMessage }}</div>

      <!-- ── Step 1: Select Order ─────────────────────────────────────── -->
      <div style="margin-bottom:18px;">
        <label class="field-label">📦 ORDER — select to auto-fill hubs</label>
        <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
          <select id="route-order" class="form-control" style="width:380px;"
                  [(ngModel)]="selectedOrderId"
                  (ngModelChange)="onOrderSelected($event)">
            <option [ngValue]="null">— No order selected (free selection) —</option>
            <option *ngFor="let o of orders; trackBy:trackById" [ngValue]="o.id">
              #{{ o.id }} · {{ o.customerName }} · Qty {{ o.quantity }} · {{ o.status }}
            </option>
          </select>
          <span *ngIf="selectedOrder" class="order-badge">
            🛒 <strong>{{ selectedOrder.customerName }}</strong>
            &nbsp;|&nbsp; Product: <strong>{{ getProductName(selectedOrder.productId) }}</strong>
            &nbsp;|&nbsp; Assigned Hub:
            <strong>{{ selectedOrder.assignedHubId ? getHubName(selectedOrder.assignedHubId) : 'None' }}</strong>
          </span>
        </div>
      </div>

      <!-- ── Step 2: Select FROM → TO hubs ────────────────────────────── -->
      <div class="hub-row">
        <div>
          <label class="field-label">FROM Hub</label>
          <select id="route-start" class="form-control" style="width:210px;"
                  [(ngModel)]="selectedStartId">
            <option [ngValue]="null" disabled>Select Start Hub</option>
            <option *ngFor="let w of uniqueWarehouses; trackBy:trackById" [ngValue]="w.id">
              {{ w.name }}
            </option>
          </select>
        </div>

        <div class="hub-arrow">→</div>

        <div>
          <label class="field-label">TO Hub</label>
          <select id="route-end" class="form-control" style="width:210px;"
                  [(ngModel)]="selectedEndId">
            <option [ngValue]="null" disabled>Select End Hub</option>
            <option *ngFor="let w of uniqueWarehouses; trackBy:trackById" [ngValue]="w.id">
              {{ w.name }}
            </option>
          </select>
        </div>

        <button id="route-calc-btn" class="btn btn-primary"
                style="padding:10px 24px;"
                (click)="calculateRoute()" [disabled]="isLoadingRoute">
          {{ isLoadingRoute ? '⚙️ Calculating...' : '🗺️ Calculate Route' }}
        </button>

        <button class="btn" style="background:#ecf0f1; color:#555; padding:10px 18px;"
                (click)="runDefault()" [disabled]="isLoadingRoute">
          ▶ Run Default
        </button>
      </div>

      <!-- ── Route Summaries ───────────────────────────────────────────── -->
      <div *ngIf="routeSummaries.length"
           style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
        <span style="font-size:0.8rem; color:#555; font-weight:600;">ROUTES FOUND:</span>
        <span *ngFor="let r of routeSummaries; let i=index"
              [class]="i === 0 ? 'route-tag route-tag-best' : 'route-tag route-tag-alt'">
          {{ i === 0 ? '🔵 Shortest' : '⚪ Alt ' + i }}
          &nbsp;{{ (r.distance / 1000) | number:'1.1-1' }} km
          &nbsp;·&nbsp;{{ (r.duration / 60) | number:'1.0-0' }} min
        </span>
      </div>

      <!-- ── Leaflet Map (always in DOM, placeholder shown when empty) ── -->
      <div class="map-wrapper" style="margin-top:18px;">
        <div #mapContainer id="route-map"></div>
        <!-- Placeholder overlay — removed once a route is drawn -->
        <div *ngIf="!routeSummaries.length" class="map-placeholder">
          <div style="font-size:2.5rem;">🗺️</div>
          <div style="font-size:1rem; color:#bdc3c7; margin-top:8px;">
            {{ isLoadingRoute ? 'Calculating route…' : 'Select hubs and click Calculate Route' }}
          </div>
        </div>
      </div>
    </div>

    <!-- ─── Demand Forecast ──────────────────────────────────────────────── -->
    <div class="card">
      <h3 style="margin-bottom:5px;">📈 Demand Forecast Engine</h3>
      <p style="color:#7f8c8d; font-size:0.85rem; margin-bottom:20px;">
        Moving-average based demand prediction with trend detection
      </p>

      <div style="display:flex; gap:10px; align-items:center; margin-bottom:20px;">
        <select id="forecast-product" class="form-control"
                [(ngModel)]="selectedProductId" style="width:250px;">
          <option [ngValue]="null">Global Average (All Products)</option>
          <option *ngFor="let p of products; trackBy:trackById" [ngValue]="p.id">
            {{ p.name }}
          </option>
        </select>
        <button id="forecast-btn" class="btn btn-success"
                (click)="getForecast()" [disabled]="isLoadingForecast">
          {{ isLoadingForecast ? '⚙️ Analyzing...' : '🔮 Run Forecast' }}
        </button>
      </div>

      <div *ngIf="forecastResult" style="display:flex; gap:20px; flex-wrap:wrap;">
        <div class="fc-box" style="border-left-color:#2ecc71;">
          <div class="fc-label">Predicted Demand</div>
          <div class="fc-val" style="color:#27ae60;">{{ forecastResult.forecast | number:'1.0-1' }}</div>
          <div class="fc-sub">units expected</div>
        </div>
        <div class="fc-box" style="border-left-color:#9b59b6;">
          <div class="fc-label">Trend</div>
          <div class="fc-val" [ngStyle]="{'color': getTrendColor(forecastResult.trend)}">
            {{ forecastResult.trend === 'increasing' ? '📈' : forecastResult.trend === 'decreasing' ? '📉' : '➡️' }}
            {{ forecastResult.trend | uppercase }}
          </div>
          <div style="margin-top:8px; color:#555; font-size:0.9rem;">
            <span *ngIf="forecastResult.trend === 'increasing'">Demand growing — consider restocking.</span>
            <span *ngIf="forecastResult.trend === 'decreasing'">Demand falling — review inventory.</span>
            <span *ngIf="forecastResult.trend === 'stable'">Demand stable — maintain supply chain.</span>
          </div>
        </div>
        <div class="fc-box" style="border-left-color:#3498db;">
          <div class="fc-label">Context</div>
          <div style="font-weight:bold; color:#2c3e50;">{{ getProductName(forecastResult.productId) }}</div>
          <div class="fc-sub">Based on last 10 orders</div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    /* ── Layout helpers ────────────────────────────────── */
    .field-label {
      font-size: 0.78rem; color: #555; display: block;
      margin-bottom: 4px; font-weight: 700;
      text-transform: uppercase; letter-spacing: 0.5px;
    }
    .hub-row { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
    .hub-arrow { font-size: 1.5rem; color: #bdc3c7; padding-bottom: 4px; }

    /* ── Order badge ──────────────────────────────────── */
    .order-badge {
      display: inline-block; background: #eaf4fd;
      border: 1px solid #aed6f1; border-radius: 6px;
      padding: 7px 14px; font-size: 0.82rem; color: #2471a3;
    }

    /* ── Route tags ───────────────────────────────────── */
    .route-tag { padding: 6px 14px; border-radius: 20px; font-size: 0.82rem; }
    .route-tag-best { background: #d6eaf8; color: #1a5276; border: 1px solid #aed6f1; font-weight: 700; }
    .route-tag-alt  { background: #f2f3f4; color: #555;   border: 1px solid #ccc; }

    /* ── Map wrapper ──────────────────────────────────── */
    .map-wrapper {
      position: relative; height: 430px;
      border-radius: 8px; border: 1px solid #dde1e5; overflow: hidden;
    }
    #route-map { height: 100%; width: 100%; z-index: 1; }
    .map-placeholder {
      position: absolute; inset: 0;
      background: #f9fafb;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      z-index: 2; pointer-events: none;
    }

    /* ── Forecast boxes ───────────────────────────────── */
    .fc-box { flex:1; min-width:200px; padding:25px; border-radius:8px; border-left:4px solid; background:#fdfffe; }
    .fc-label { font-size:0.85rem; color:#7f8c8d; text-transform:uppercase; letter-spacing:1px; margin-bottom:8px; }
    .fc-val { font-size:2.5rem; font-weight:bold; line-height:1; }
    .fc-sub { color:#95a5a6; margin-top:5px; font-size:0.85rem; }
  `]
})
export class OptimizationComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild('mapContainer') mapContainer!: ElementRef;

  // ── Data ──────────────────────────────────────────────────────────────────
  warehouses:      any[] = [];
  uniqueWarehouses: any[] = [];
  products:        any[] = [];
  orders:          any[] = [];

  // ── Selection state ───────────────────────────────────────────────────────
  selectedOrderId:   number | null = null;
  selectedOrder:     any = null;
  selectedStartId:   number | null = null;
  selectedEndId:     number | null = null;
  selectedProductId: number | null = null;

  // ── Loading / error flags ─────────────────────────────────────────────────
  isLoadingRoute    = false;
  isLoadingForecast = false;
  errorMessage      = '';

  // ── Route results ─────────────────────────────────────────────────────────
  routeSummaries: { distance: number; duration: number }[] = [];
  forecastResult: any = null;

  // ── Leaflet internals ─────────────────────────────────────────────────────
  private map: L.Map | null = null;
  private routeLayers: L.Layer[] = [];

  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnInit() {
    // Always force a fresh fetch so every hub in the DB appears
    this.api.invalidateWarehouseCache();
    this.api.getWarehouses().subscribe({
      next: res => {
        this.warehouses      = res || [];
        this.uniqueWarehouses = this.deduplicateWarehouses(this.warehouses);
      }
    });
    this.api.getProducts().subscribe({ next: res => this.products = res || [] });
    this.api.getOrders().subscribe({   next: res => this.orders   = res || [] });
  }

  ngAfterViewInit() {
    this.initMap();
  }

  ngOnDestroy() {
    if (this.map) { this.map.remove(); this.map = null; }
  }

  // ── Map initialisation ────────────────────────────────────────────────────
  private initMap() {
    if (this.map || !this.mapContainer?.nativeElement) return;

    this.map = L.map(this.mapContainer.nativeElement, { zoomControl: true })
                .setView([20.5937, 78.9629], 5);   // Centre on India

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(this.map);
  }

  // ── Hub deduplication (case-insensitive) + name normalisation ────────────
  private deduplicateWarehouses(list: any[]): any[] {
    const seen = new Map<string, any>();
    for (const w of list) {
      const key = w.name.trim().toLowerCase();
      if (!seen.has(key)) {
        const name = w.name.trim();
        seen.set(key, { ...w, name: name.charAt(0).toUpperCase() + name.slice(1) });
      }
    }
    return Array.from(seen.values());
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  trackById(_: number, item: any) { return item.id; }

  getProductName(id: number): string {
    if (!id) return 'Global Average (All Products)';
    const p = this.products.find(x => x.id === id);
    return p ? p.name : `Product #${id}`;
  }

  getHubName(id: number): string {
    const w = this.warehouses.find(x => x.id === id);
    return w ? w.name : `Hub #${id}`;
  }

  getTrendColor(trend: string): string {
    if (trend === 'increasing') return '#27ae60';
    if (trend === 'decreasing') return '#e74c3c';
    return '#f39c12';
  }

  // ── Order auto-fill ───────────────────────────────────────────────────────
  onOrderSelected(orderId: number | null) {
    if (!orderId) { this.selectedOrder = null; return; }
    this.selectedOrder = this.orders.find(o => o.id === orderId) ?? null;

    // Pre-fill FROM hub to the assigned hub for this order
    if (this.selectedOrder?.assignedHubId) {
      this.selectedStartId = this.selectedOrder.assignedHubId;
    }
  }

  // ── Route calculation ─────────────────────────────────────────────────────
  calculateRoute() {
    this.errorMessage = '';
    if (!this.selectedStartId || !this.selectedEndId) {
      this.errorMessage = 'Please select both a Start and End hub.'; return;
    }
    if (this.selectedStartId === this.selectedEndId) {
      this.errorMessage = 'Start and End hubs must be different.'; return;
    }

    const fromHub = this.warehouses.find(w => w.id === this.selectedStartId);
    const toHub   = this.warehouses.find(w => w.id === this.selectedEndId);
    if (!fromHub || !toHub) {
      this.errorMessage = 'Could not resolve hub coordinates from the database.'; return;
    }

    this.isLoadingRoute = true;
    this.routeSummaries = [];

    this.api.getRouteFromOSRM(fromHub.latitude, fromHub.longitude, toHub.latitude, toHub.longitude)
      .subscribe({
        next: (data: any) => {
          this.isLoadingRoute = false;
          if (data?.routes?.length) {
            this.routeSummaries = data.routes.map((r: any) => ({
              distance: r.distance,
              duration: r.duration
            }));
            // Let Angular render (removes placeholder), then draw on the map
            this.cdr.detectChanges();
            setTimeout(() => {
              if (this.map) this.map.invalidateSize();
              this.drawRoutes(data.routes, fromHub, toHub);
            }, 50);
          } else {
            this.errorMessage = 'OSRM returned no routes for this pair of coordinates.';
          }
        },
        error: () => {
          this.isLoadingRoute = false;
          this.errorMessage = 'Route calculation failed — check backend or OSRM connectivity.';
        }
      });
  }

  runDefault() {
    if (this.uniqueWarehouses.length < 2) {
      this.errorMessage = 'Add at least 2 hubs to use default routing.'; return;
    }
    this.selectedStartId = this.uniqueWarehouses[0].id;
    this.selectedEndId   = this.uniqueWarehouses[this.uniqueWarehouses.length - 1].id;
    this.calculateRoute();
  }

  // ── Leaflet drawing ───────────────────────────────────────────────────────
  private drawRoutes(routes: any[], fromHub: any, toHub: any) {
    if (!this.map) return;

    // Remove old layers
    this.routeLayers.forEach(l => this.map!.removeLayer(l));
    this.routeLayers = [];

    const allCoords: L.LatLngTuple[] = [];

    routes.forEach((route: any, idx: number) => {
      // OSRM returns [lng, lat] — Leaflet needs [lat, lng]
      const coords: L.LatLngTuple[] = route.geometry.coordinates.map(
        (c: [number, number]) => [c[1], c[0]] as L.LatLngTuple
      );
      coords.forEach(c => allCoords.push(c));

      const isBest  = idx === 0;
      const color   = isBest ? '#2980b9' : '#95a5a6';
      const weight  = isBest ? 6 : 3;
      const opacity = isBest ? 0.9 : 0.55;

      const line = L.polyline(coords, { color, weight, opacity }).addTo(this.map!);
      this.routeLayers.push(line);

      // Popup on the shortest route at the midpoint
      if (isBest) {
        const mid = coords[Math.floor(coords.length / 2)];
        const popup = L.popup({ closeButton: false })
          .setLatLng(mid)
          .setContent(
            `<div style="font-family:sans-serif; text-align:center;">
               <b style="color:#2980b9;">🔵 Shortest Route</b><br>
               <span style="font-size:0.95rem;">
                 ${(route.distance / 1000).toFixed(1)} km &nbsp;·&nbsp;
                 ${Math.round(route.duration / 60)} min
               </span>
             </div>`
          )
          .openOn(this.map!);
        this.routeLayers.push(popup as unknown as L.Layer);
      }
    });

    // FROM marker
    const fromMarker = L.marker([fromHub.latitude, fromHub.longitude])
      .bindPopup(
        `<b style="color:#27ae60;">🟢 FROM: ${fromHub.name}</b><br>
         <small>${fromHub.latitude}, ${fromHub.longitude}</small>`
      )
      .addTo(this.map!);

    // TO marker
    const toMarker = L.marker([toHub.latitude, toHub.longitude])
      .bindPopup(
        `<b style="color:#e74c3c;">🔴 TO: ${toHub.name}</b><br>
         <small>${toHub.latitude}, ${toHub.longitude}</small>`
      )
      .addTo(this.map!);

    this.routeLayers.push(fromMarker, toMarker);

    // Fit the map to show the entire route
    if (allCoords.length > 0) {
      this.map!.fitBounds(L.latLngBounds(allCoords), { padding: [40, 40] });
    }
  }

  // ── Demand Forecast (unchanged) ───────────────────────────────────────────
  getForecast() {
    this.isLoadingForecast = true;
    this.api.getForecast(this.selectedProductId ?? undefined).subscribe({
      next: res  => { this.forecastResult = res; this.isLoadingForecast = false; },
      error: ()  => { this.isLoadingForecast = false; }
    });
  }
}
