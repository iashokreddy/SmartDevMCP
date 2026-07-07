import { z } from 'zod';
import * as fs from 'fs/promises';
import * as path from 'path';
import { MCPPlugin, PluginContext, ToolResult, ExecutionContext } from '../types';

export const merepathBusinessPlugin: MCPPlugin = {
  name: 'merepath-business',
  version: '1.0.0',
  description: 'MerePath domain tools: Passenger, Driver, Ride, Fare, Payments, Notifications, Analytics',

  capabilities: {
    tools: [
      {
        name: 'merepath_ride_flow',
        description: 'Generate documentation for a complete ride lifecycle flow with all states and transitions.',
        category: 'merepath',
        permissions: ['filesystem:read'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const flow = `# MerePath Ride Lifecycle

## States
SEARCHING → ACCEPTED → DRIVER_ARRIVING → ARRIVED → OTP_VERIFIED → IN_PROGRESS → COMPLETED
                                                                                      ↘ CANCELLED

## Flow
1. Passenger requests ride (POST /rides)
   - Fare calculated from FareConfig + surge zones
   - OTP generated for pickup verification
   - Status: SEARCHING
   
2. System finds nearby drivers (Socket.IO: ride:new-request)
   - Query Redis GEO for drivers within 5km
   - Send to max 5 drivers simultaneously
   
3. Driver accepts (Socket.IO: ride:accept)
   - Status: ACCEPTED → DRIVER_ARRIVING
   - Passenger notified via FCM + Socket
   
4. Driver arrives at pickup
   - Status: ARRIVED
   - Passenger shares OTP
   
5. OTP verified → Ride starts
   - Status: OTP_VERIFIED → IN_PROGRESS
   - Live tracking begins
   
6. Driver reaches destination
   - Status: COMPLETED
   - Payment processed (Razorpay/UPI/Cash)
   - Rating prompt shown

## Cancellation
- Before acceptance: free
- After acceptance: cancellation fee from FareConfig
- After OTP: not cancellable

## Payment Methods
UPI | Google Pay | PhonePe | Paytm | BHIM | Cash | Wallet`;
          return { content: [{ type: 'text', text: flow }] };
        },
      },
      {
        name: 'merepath_fare_calculate',
        description: 'Calculate fare for a ride based on distance, time, and vehicle type. Uses the FareConfig from database.',
        category: 'merepath',
        inputSchema: z.object({
          distanceKm: z.number().describe('Distance in kilometers'),
          durationMinutes: z.number().describe('Estimated duration in minutes'),
          vehicleType: z.enum(['MINI', 'SEDAN', 'SUV', 'PREMIUM', 'AUTO', 'BIKE']),
          surgeMultiplier: z.number().optional().describe('Surge pricing multiplier (default: 1)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          // Default fare configs (matches database seed)
          const configs: Record<string, { baseFare: number; perKm: number; perMin: number; minimum: number; booking: number }> = {
            MINI: { baseFare: 30, perKm: 8, perMin: 1.5, minimum: 50, booking: 5 },
            SEDAN: { baseFare: 50, perKm: 12, perMin: 2, minimum: 80, booking: 10 },
            SUV: { baseFare: 80, perKm: 16, perMin: 2.5, minimum: 120, booking: 15 },
            PREMIUM: { baseFare: 100, perKm: 20, perMin: 3, minimum: 150, booking: 20 },
            AUTO: { baseFare: 20, perKm: 6, perMin: 1, minimum: 30, booking: 0 },
            BIKE: { baseFare: 15, perKm: 5, perMin: 0.8, minimum: 25, booking: 0 },
          };

          const config = configs[input.vehicleType];
          const surge = input.surgeMultiplier || 1;
          const distanceFare = input.distanceKm * config.perKm;
          const timeFare = input.durationMinutes * config.perMin;
          const subtotal = config.baseFare + distanceFare + timeFare + config.booking;
          const total = Math.max(Math.round(subtotal * surge), config.minimum);

          const breakdown = `Fare Calculation (${input.vehicleType})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Distance: ${input.distanceKm} km × ₹${config.perKm} = ₹${Math.round(distanceFare)}
Duration: ${input.durationMinutes} min × ₹${config.perMin} = ₹${Math.round(timeFare)}
Base fare:                           ₹${config.baseFare}
Booking fee:                         ₹${config.booking}
Surge (${surge}x):                   ${surge > 1 ? `×${surge}` : 'None'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Total:                               ₹${total}
(Minimum fare: ₹${config.minimum})`;

          return { content: [{ type: 'text', text: breakdown }] };
        },
      },
      {
        name: 'merepath_driver_matching',
        description: 'Explain the driver matching algorithm and configuration.',
        category: 'merepath',
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const doc = `# Driver Matching Algorithm

## Strategy
1. Query Redis GEO: GEORADIUS driver:locations <lng> <lat> 5 km ASC COUNT 20
2. Filter: driver.availability === 'ONLINE' && driver.status === 'APPROVED'
3. Filter by vehicle type match
4. Sort by:
   - Distance (closest first)
   - Acceptance rate (higher = priority)
   - Average rating (higher = priority)
5. Send ride request to top 5 drivers via Socket.IO
6. First to accept wins (30s timeout per driver)
7. If all reject → expand radius to 10km, retry once
8. If still no match → Status: NO_DRIVERS

## Redis Keys
- driver:locations (GEOSPATIAL) — lat/lng of online drivers
- driver:{id}:meta (HASH) — heading, updatedAt
- ride:{id}:pending (SET) — drivers who received the request

## Configuration
- NEARBY_DRIVER_RADIUS_KM: 5
- MAX_NEARBY_DRIVERS: 20
- DRIVER_RESPONSE_TIMEOUT_MS: 30000
- RIDE_SEARCH_TIMEOUT_MS: 60000`;

          return { content: [{ type: 'text', text: doc }] };
        },
      },
      {
        name: 'merepath_generate_test_data',
        description: 'Generate realistic test/demo data for MerePath (users, drivers, rides, payments).',
        category: 'merepath',
        permissions: ['filesystem:write'],
        inputSchema: z.object({
          type: z.enum(['users', 'drivers', 'rides', 'all']).describe('Type of data to generate'),
          count: z.number().optional().describe('Number of records (default: 10)'),
        }),
        handler: async (input, ctx: ExecutionContext): Promise<ToolResult> => {
          const count = input.count || 10;
          const indianNames = ['Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan', 'Ananya', 'Diya', 'Saanvi', 'Aanya', 'Priya'];
          const lastNames = ['Sharma', 'Patel', 'Singh', 'Kumar', 'Gupta', 'Reddy', 'Joshi', 'Nair', 'Verma', 'Mehta'];
          const cities = [{ lat: 12.9716, lng: 77.5946 }, { lat: 19.076, lng: 72.8777 }, { lat: 28.6139, lng: 77.209 }];

          const records: any[] = [];
          for (let i = 0; i < count; i++) {
            const first = indianNames[i % indianNames.length];
            const last = lastNames[i % lastNames.length];
            const city = cities[i % cities.length];
            records.push({
              firstName: first, lastName: last,
              phone: `+91${9000000000 + i}`,
              email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
              latitude: city.lat + (Math.random() - 0.5) * 0.1,
              longitude: city.lng + (Math.random() - 0.5) * 0.1,
            });
          }

          const outPath = path.join(ctx.workspacePath, `test-data-${input.type}.json`);
          await fs.writeFile(outPath, JSON.stringify(records, null, 2), 'utf-8');
          return { content: [{ type: 'text', text: `Generated ${count} ${input.type} records → test-data-${input.type}.json` }] };
        },
      },
      {
        name: 'merepath_api_overview',
        description: 'List all MerePath API endpoints with methods, paths, and auth requirements.',
        category: 'merepath',
        permissions: ['filesystem:read'],
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const modulesDir = path.join(ctx.workspacePath, 'packages/api/src/modules');
          const results: string[] = ['# MerePath API Endpoints\n'];

          try {
            const modules = await fs.readdir(modulesDir);
            for (const mod of modules) {
              const routerFile = path.join(modulesDir, mod, `${mod}.router.ts`);
              try {
                const content = await fs.readFile(routerFile, 'utf-8');
                const routes = content.matchAll(/router\.(get|post|put|delete)\(['"]([^'"]+)['"]/g);
                results.push(`## ${mod.charAt(0).toUpperCase() + mod.slice(1)}`);
                for (const r of routes) {
                  results.push(`  ${r[1].toUpperCase().padEnd(6)} /api/v1/${mod}${r[2]}`);
                }
              } catch { /* skip */ }
            }
          } catch { results.push('Could not read modules directory'); }

          return { content: [{ type: 'text', text: results.join('\n') }] };
        },
      },
      {
        name: 'merepath_socket_events',
        description: 'Document all Socket.IO events used in the MerePath realtime system.',
        category: 'merepath',
        inputSchema: z.object({}),
        handler: async (_input, ctx: ExecutionContext): Promise<ToolResult> => {
          const doc = `# MerePath Socket.IO Events

## Client → Server
| Event | Payload | Role |
|-------|---------|------|
| driver:location | { latitude, longitude, heading } | Driver |
| driver:availability | 'ONLINE' \\| 'OFFLINE' | Driver |
| ride:accept | { rideId, passengerId } | Driver |
| ride:reject | { rideId } | Driver |
| tracking:start | driverId | Passenger |
| tracking:stop | driverId | Passenger |
| nearby:drivers | { latitude, longitude, radiusKm } | Passenger |
| chat:message | { rideId, message, recipientId } | Both |

## Server → Client
| Event | Payload | Target |
|-------|---------|--------|
| driver:location-update | { driverId, latitude, longitude, heading } | Passenger |
| ride:new-request | { rideId, pickup, drop, fare, vehicleType } | Driver |
| ride:accepted | { rideId, driverId } | Passenger |
| ride:status-changed | { rideId, status } | Both |
| ride:driver-rejected | { driverId } | System |
| nearby:drivers-update | [{ driverId, distance, lat, lng }] | Passenger |
| chat:new-message | { rideId, senderId, message } | Recipient |
| driver:availability-changed | { status } | Driver |`;

          return { content: [{ type: 'text', text: doc }] };
        },
      },
    ],
  },

  async initialize(ctx: PluginContext) {
    ctx.logger.info('MerePath Business plugin loaded');
  },
};
