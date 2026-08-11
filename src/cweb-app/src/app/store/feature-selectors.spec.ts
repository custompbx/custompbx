import {initialState as configInitial} from './config/config.state.struct';
import {
  selectCallcenter,
  selectCallcenterError,
  selectConfigurationLoadCounter,
  selectSofia,
} from './config/config.selectors';
import {initialState as directoryInitial} from './directory/directory.reducers';
import {
  selectDirectoryDomains,
  selectDirectoryError,
  selectDirectoryUsers,
} from './directory/directory.selectors';
import {initialState as phoneInitial} from './phone/phone.reducers';
import {selectPhoneIsRunning, selectPhoneUserName} from './phone/phone.selectors';

describe('feature selectors', () => {
  it('returns stable directory collection references', () => {
    expect(selectDirectoryDomains.projector(directoryInitial)).toBe(directoryInitial.domains);
    expect(selectDirectoryUsers.projector(directoryInitial)).toBe(directoryInitial.users);
    expect(selectDirectoryError.projector(directoryInitial)).toBeNull();
  });

  it('isolates configuration collections and progress state', () => {
    const callcenter = selectCallcenter.projector(configInitial);
    const sofia = selectSofia.projector(configInitial);

    expect(callcenter).toBe(selectCallcenter.projector(configInitial));
    expect(sofia).toBe(selectSofia.projector(configInitial));
    expect(selectConfigurationLoadCounter.projector(configInitial)).toBe(configInitial.loadCounter);
    expect(selectCallcenterError.projector(callcenter)).toBeNull();
  });

  it('projects only the phone fields consumed by the users panel', () => {
    expect(selectPhoneIsRunning.projector(phoneInitial)).toBe(false);
    expect(selectPhoneUserName.projector(phoneInitial)).toBe('');
  });
});
