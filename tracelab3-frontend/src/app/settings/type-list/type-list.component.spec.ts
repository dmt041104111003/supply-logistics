import { fakeAsync, tick } from '@angular/core/testing';
import { NEVER, of } from 'rxjs';
import { TypeListComponent } from './type-list.component';

describe('Settings category list', () => {
  it('loads once, times out locally, and can retry without blocking other lists', fakeAsync(() => {
    const getFacilityTypeListByMap = jasmine.createSpy().and.returnValues(
      NEVER,
      of({ status: 'OK', data: { items: [], count: 0 } })
    );
    const global = jasmine.createSpyObj('global', ['showLoading']);
    const component = new TypeListComponent(
      { getFacilityTypeListByMap } as any, null, null, null, null, null, null, null,
      global, { userProfile$: of(null) } as any
    );
    component.type = 'facility-types';
    component.ngOnChanges();
    component.ngOnInit();
    const states: string[] = [];
    const subscription = component.types$.subscribe(result => states.push(result.state));
    tick(200);
    expect(getFacilityTypeListByMap).toHaveBeenCalledTimes(1);
    expect(states).toEqual(['loading']);
    tick(8000);
    expect(states).toEqual(['loading', 'error']);
    component.reloadPage();
    expect(states).toEqual(['loading', 'error', 'loading', 'ready']);
    expect(getFacilityTypeListByMap).toHaveBeenCalledTimes(2);
    expect(global.showLoading).not.toHaveBeenCalled();
    subscription.unsubscribe();
  }));
});
