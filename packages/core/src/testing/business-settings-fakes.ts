import {
  DEFAULT_BUSINESS_SETTINGS,
  type BusinessSettings,
  type IBusinessSettings,
} from "../ops/business-settings";

/** The admin's business settings, changed by tests. */
export class InMemoryBusinessSettings implements IBusinessSettings {
  value: BusinessSettings;

  constructor(value: BusinessSettings = DEFAULT_BUSINESS_SETTINGS) {
    this.value = value;
  }

  current(): Promise<BusinessSettings> {
    return Promise.resolve(this.value);
  }
}
