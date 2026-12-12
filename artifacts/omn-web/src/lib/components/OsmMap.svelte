<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import L from 'leaflet'
  import 'leaflet/dist/leaflet.css'

  export interface MapPin {
    id: string
    name: string
    slug?: string
    lat: number
    lng: number
    subtitle?: string
    verified?: boolean
  }

  let {
    pins = [],
    center = [19.076, 76.5] as [number, number],
    zoom = 5,
    height = '340px',
    picker = false,
    onPick,
    onSelectPin,
  }: {
    pins?: MapPin[]
    center?: [number, number]
    zoom?: number
    height?: string
    picker?: boolean
    onPick?: (coords: { lat: number; lng: number }) => void
    onSelectPin?: (pin: MapPin) => void
  } = $props()

  let container: HTMLDivElement | undefined = $state()
  let map: L.Map | null = null
  let markerLayer: L.LayerGroup | null = null
  let pickerMarker: L.Marker | null = null

  function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }
      return entities[character] ?? character
    })
  }

  function createSquareIcon(isVerified = true) {
    return L.divIcon({
      className: 'omn-osm-pin',
      html: `<div style="width:16px;height:16px;border-radius:4px;background:${
        isVerified ? 'var(--color-accent)' : 'var(--color-ink)'
      };border:2px solid var(--color-surface);outline:1px solid var(--color-ink);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    })
  }

  function renderMarkers() {
    if (!map || !markerLayer) return
    markerLayer.clearLayers()

    for (const pin of pins) {
      const m = L.marker([pin.lat, pin.lng], {
        icon: createSquareIcon(pin.verified ?? true),
      })
      const safeName = escapeHtml(pin.name)
      const safeSubtitle = pin.subtitle ? escapeHtml(pin.subtitle) : ''
      const profileHref = pin.slug ? `/masjid/${encodeURIComponent(pin.slug)}` : ''
      const popupHtml = `
        <div style="font-family:var(--font-body);font-size:13px;color:var(--color-ink);min-width:160px;">
          <div style="font-weight:600;margin-bottom:2px;">${safeName}</div>
          ${safeSubtitle ? `<div style="opacity:0.75;margin-bottom:6px;">${safeSubtitle}</div>` : ''}
          ${
            profileHref
              ? `<a href="${profileHref}" style="color:var(--color-accent);text-decoration:underline;">Open masjid profile</a>`
              : ''
          }
        </div>
      `
      m.bindPopup(popupHtml)
      if (onSelectPin) {
        m.on('click', () => onSelectPin(pin))
      }
      m.addTo(markerLayer)
    }

    if (!picker && pins.length > 1) {
      const bounds = L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number]))
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 })
    } else if (!picker && pins.length === 1) {
      map.setView([pins[0]!.lat, pins[0]!.lng], Math.max(zoom, 14))
    }
  }

  onMount(() => {
    if (!container) return
    map = L.map(container, {
      center,
      zoom,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    markerLayer = L.layerGroup().addTo(map)

    if (picker) {
      pickerMarker = L.marker(center, {
        draggable: true,
        icon: createSquareIcon(true),
      }).addTo(map)

      pickerMarker.on('dragend', () => {
        const ll = pickerMarker?.getLatLng()
        if (ll) onPick?.({ lat: Number(ll.lat.toFixed(6)), lng: Number(ll.lng.toFixed(6)) })
      })

      map.on('click', (e: L.LeafletMouseEvent) => {
        pickerMarker?.setLatLng(e.latlng)
        onPick?.({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        })
      })
    }

    renderMarkers()
  })

  $effect(() => {
    // Reactively update markers when pins change
    void pins
    renderMarkers()
  })

  $effect(() => {
    if (picker && map && pickerMarker && center) {
      pickerMarker.setLatLng(center)
    }
  })

  onDestroy(() => {
    map?.remove()
    map = null
  })
</script>

<div class="map-frame" style="height: {height};" bind:this={container}></div>
{#if picker}
  <p class="muted" style="font-size: 14px; margin-top: 6px;">
    Click anywhere on the OpenStreetMap view or drag the pin to set the exact masjid location.
  </p>
{/if}
