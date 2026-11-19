import {DestroyRef, Injectable, computed, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize} from 'rxjs';
import {WsDataService} from './ws-data.service';

// Directory names are stored bare. The XML dialplan expands channel variables
// written as ${name}, while caller profile fields are also addressable directly.
const directoryNames = [
  'user_context', 'accountcode', 'toll_allow', 'callgroup',
  'effective_caller_id_name', 'effective_caller_id_number',
  'outbound_caller_id_name', 'outbound_caller_id_number',
  'directory_full_name', 'default_language',
  'hold_music', 'record_stereo', 'call_timeout', 'continue_on_fail',
  'hangup_after_bridge', 'ringback', 'transfer_ringback',
];

const profileNames = [
  'destination_number', 'caller_id_number', 'caller_id_name', 'context',
  'network_addr', 'ani', 'aniii', 'rdnis', 'username', 'dialplan', 'source',
  'uuid', 'chan_name', 'callee_id_name', 'callee_id_number',
  'orig_caller_id_name', 'orig_caller_id_number', 'transfer_source', 'profile_index',
  'caller_ton', 'caller_numplan', 'destination_number_ton', 'destination_number_numplan',
  'ani_ton', 'ani_numplan', 'rdnis_ton', 'rdnis_numplan',
  'screen_bit', 'privacy_hide_name', 'privacy_hide_number',
  'profile_created_time', 'created_time', 'answered_time', 'progress_time',
  'progress_media_time', 'hungup_time', 'transferred_time',
];

const channelNames = [
  'domain_name', 'direction', 'call_debug', 'sip_call_id', 'sip_auth_username',
  'sip_from_user', 'sip_from_host', 'sip_to_user', 'sip_to_host',
  'sip_req_user', 'sip_req_host', 'sip_network_ip', 'sip_h_P-Asserted-Identity',
  'hangup_cause', 'bridge_hangup_cause', 'originate_disposition', 'read_result',
];

const profileSuggestions = profileNames.map(name => ({name}));

function dialplanSuggestions(configured: readonly string[]) {
  const variables = new Set([...channelNames, ...directoryNames, ...configured]);
  return [...profileSuggestions, ...Array.from(variables, name => ({name: '${' + name + '}'}))];
}

export const dialplanFieldSuggestions = dialplanSuggestions([]);

@Injectable()
export class FreeswitchVariableNames {
  private readonly ws = inject(WsDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly configuredNames = signal<readonly string[]>([]);
  private loading = false;
  private nextLoadAt = 0;

  readonly directory = computed(() => [...new Set([...directoryNames, ...this.configuredNames()])].map(name => ({name})));
  readonly dialplan = computed(() => dialplanSuggestions(this.configuredNames()));

  load(): void {
    if (this.loading || Date.now() < this.nextLoadAt) return;
    this.loading = true;
    this.ws.getDirectoryVariableNames().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.loading = false; }),
    ).subscribe({
      next: reply => {
        if (!reply.error && Array.isArray(reply.data)) {
          this.configuredNames.set(reply.data.filter((name): name is string =>
            typeof name === 'string' && /^[\w.-]+$/.test(name)));
          this.nextLoadAt = Date.now() + 60_000;
        } else {
          this.nextLoadAt = Date.now() + 2000;
        }
      },
      error: () => { this.nextLoadAt = Date.now() + 2000; },
    });
  }
}
