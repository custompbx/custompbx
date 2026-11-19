import {ChangeDetectionStrategy, Component, computed, input, output} from '@angular/core';

export interface SipPacket {
  hep_src_ip?: string | null;
  hep_src_port?: number | string | null;
  hep_dst_ip?: string | null;
  hep_dst_port?: number | string | null;
  hep_timestamp?: string | null;
  sip_first_method?: string | null;
  sip_cseq_method?: string | null;
  hep_payload?: string | null;
}

export function sipEndpoint(ip?: string | null, port?: number | string | null): string {
  if (!ip) return '—';
  if (!port) return ip;
  return (ip.includes(':') && !ip.startsWith('[') ? '[' + ip + ']' : ip) + ':' + port;
}

export function sipPacketLabel(packet: SipPacket): string {
  const method = packet.sip_first_method?.trim() || packet.sip_cseq_method?.trim() || '—';
  const cseq = packet.sip_cseq_method?.trim();
  return /^[1-6]\d{2}$/.test(method) && cseq ? method + ' · ' + cseq : method;
}

function packetColor(method?: string | null): string {
  if (/^[456]\d{2}$/.test(method ?? '')) return '#b91c1c';
  if (/^3\d{2}$/.test(method ?? '')) return '#92400e';
  if (/^2\d{2}$/.test(method ?? '')) return '#137344';
  return '#3949ab';
}

const laneWidth = 208;
const rowHeight = 56;

@Component({
  standalone: true,
  selector: 'app-svg-seq-diagram',
  templateUrl: './svg-seq-diagram.component.svg',
  styleUrl: './svg-seq-diagram.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SvgSeqDiagramComponent {
  readonly inData = input<readonly SipPacket[]>([]);
  readonly activePacket = input(0);
  readonly packetSelected = output<number>();

  readonly diagram = computed(() => {
    const lanes = new Map<string, number>();
    const lane = (address: string): number => {
      const position = lanes.get(address);
      if (position !== undefined) return position;
      const x = 126 + laneWidth * lanes.size;
      lanes.set(address, x);
      return x;
    };

    const packets = this.inData().map((packet, index) => {
      const source = sipEndpoint(packet.hep_src_ip, packet.hep_src_port);
      const destination = sipEndpoint(packet.hep_dst_ip, packet.hep_dst_port);
      const from = lane(source);
      const to = lane(destination);
      const y = 83 + rowHeight * index;
      const direction = to >= from ? 1 : -1;
      const label = sipPacketLabel(packet);
      const local = from === to;
      const line = local
        ? 'M' + from + ' ' + y + ' h52 v12 h-52'
        : 'M' + from + ' ' + y + ' H' + to;
      const arrowY = local ? y + 12 : y;
      const arrowX = to + (local ? 7 : -direction * 7);
      return {
        y, label, line, color: packetColor(packet.sip_first_method),
        center: local ? from + 51 : (from + to) / 2,
        stamp: packet.hep_timestamp?.split(/[ T]/).at(-1) ?? '',
        description: (index + 1) + '. ' + label + ', ' + source + ' → ' + destination,
        arrow: 'M' + arrowX + ' ' + (arrowY - 4) + ' L' + to + ' ' + arrowY + ' L' + arrowX + ' ' + (arrowY + 4),
      };
    });
    return {
      lanes: Array.from(lanes, ([address, x]) => ({address, x})),
      packets,
      width: lanes.size * laneWidth + 44,
      height: packets.length * rowHeight + 54,
    };
  });
}
