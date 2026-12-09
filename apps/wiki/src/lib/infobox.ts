import {
  formatFuzzyDate,
  type AnyEntry,
  type FuzzyDate,
  type Locale,
  type World,
} from '@arift/world-data';
import type { UiStrings } from '../i18n/ui.ts';
import { entryUrl, explorerUrl } from './urls.ts';

export interface InfoboxValue {
  text: string;
  href?: string;
}

export interface InfoboxRow {
  label: string;
  values: InfoboxValue[];
}

const KM_PER_AU = 149_597_870.7;

/** Structured facts of an entry, formatted for display. */
export function infobox(world: World, entry: AnyEntry, locale: Locale, t: UiStrings): InfoboxRow[] {
  const rows: InfoboxRow[] = [];
  const num = (value: number, digits = 2) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  const add = (label: string, ...values: InfoboxValue[]) => {
    if (values.length) rows.push({ label, values });
  };
  const ref = (id: string | undefined): InfoboxValue[] =>
    id ? [{ text: world.title(id, locale), href: entryUrl(locale, id) }] : [];
  const date = (value: FuzzyDate | undefined): InfoboxValue[] =>
    value ? [{ text: formatFuzzyDate(value, locale) }] : [];
  const kind = (value: string) => ({ text: t.kinds[value] ?? value });

  switch (entry.type) {
    case 'body': {
      const { data } = entry;
      add(t.fields.kind, kind(data.kind));
      add(t.fields.parent, ...ref(data.parent));
      if (data.radiusKm !== undefined) {
        add(t.fields.radiusKm, { text: `${num(data.radiusKm, 1)} ${t.units.km}` });
      }
      if (data.belt) {
        const au = (km: number) => num(km / KM_PER_AU, 2);
        add(t.fields.beltRange, {
          text: `${au(data.belt.innerRadiusKm)} – ${au(data.belt.outerRadiusKm)} ${t.units.au}`,
        });
      }
      if (data.orbit) {
        const { semiMajorAxisKm, periodDays, eccentricity } = data.orbit;
        add(t.fields.semiMajorAxis, {
          text:
            semiMajorAxisKm > KM_PER_AU / 10
              ? `${num(semiMajorAxisKm / KM_PER_AU, 3)} ${t.units.au}`
              : `${num(semiMajorAxisKm, 0)} ${t.units.km}`,
        });
        add(t.fields.period, {
          text:
            periodDays > 730
              ? `${num(periodDays / 365.25)} ${t.units.years}`
              : `${num(periodDays)} ${t.units.days}`,
        });
        add(t.fields.eccentricity, { text: num(eccentricity, 4) });
      }
      if (data.stellar && data.stellar.distanceLy > 0) {
        add(t.fields.distance, { text: `${num(data.stellar.distanceLy)} ${t.units.ly}` });
      }
      break;
    }
    case 'settlement': {
      const { data } = entry;
      add(t.fields.kind, kind(data.kind));
      add(t.fields.body, ...ref(data.body));
      if (data.orbital) add(t.fields.orbital, { text: t.yes });
      if (data.lagrange) {
        const secondary = world.get(data.body);
        const primary = secondary?.type === 'body' ? secondary.data.parent : undefined;
        const pair = primary
          ? ` (${world.title(primary, locale)}–${world.title(data.body, locale)})`
          : '';
        add(t.fields.lagrange, { text: `${data.lagrange}${pair}` });
      }
      add(t.fields.founded, ...date(data.founded));
      add(t.fields.abandoned, ...date(data.abandoned));
      add(t.fields.faction, ...ref(data.faction));
      const census = data.population[data.population.length - 1];
      if (census) {
        const count = new Intl.NumberFormat(locale, {
          notation: 'compact',
          maximumFractionDigits: 1,
        }).format(census.count);
        add(t.fields.population, { text: `${count} (${t.population.census} ${census.date.iso})` });
      }
      break;
    }
    case 'probe': {
      const { data } = entry;
      const model = world.toModel().probes.find((p) => p.id === entry.id);
      add(t.fields.launched, ...date(data.launched));
      add(t.fields.origin, ...ref(data.origin));
      add(t.fields.destination, ...ref(data.destination));
      add(t.fields.cruiseSpeed, { text: `${num(data.cruiseSpeedC, 3)} ${t.units.c}` });
      if (model) add(t.fields.arrival, { text: String(Math.floor(model.arrivalYear)) });
      add(t.fields.faction, ...ref(data.faction));
      break;
    }
    case 'faction': {
      const { data } = entry;
      add(t.fields.founded, ...date(data.founded));
      add(t.fields.dissolved, ...date(data.dissolved));
      add(t.fields.headquarters, ...ref(data.headquarters));
      break;
    }
    case 'character': {
      const { data } = entry;
      add(t.fields.born, ...date(data.born));
      add(t.fields.died, ...date(data.died));
      add(t.fields.birthplace, ...ref(data.birthplace));
      add(t.fields.faction, ...ref(data.faction));
      break;
    }
    case 'technology':
      add(t.fields.introduced, ...date(entry.data.introduced));
      break;
    case 'event': {
      const { data } = entry;
      add(t.fields.date, ...date(data.date));
      add(t.fields.end, ...date(data.end));
      add(t.fields.related, ...data.related.flatMap((id) => ref(id)));
      break;
    }
  }
  add(t.fields.tags, ...entry.data.tags.map((tag) => ({ text: tag })));
  return rows;
}

/** Where to look at an entry in the explorer, if it has a spatial meaning. */
export function explorerLinkFor(world: World, entry: AnyEntry, locale: Locale): string | undefined {
  switch (entry.type) {
    case 'body': {
      if (entry.data.stellar && entry.data.stellar.distanceLy > 0) {
        return explorerUrl(locale, 'neighborhood');
      }
      const explorable =
        entry.data.kind !== 'belt' &&
        (world.satellites(entry.id).length > 0 || world.settlementsOn(entry.id).length > 0);
      return explorerUrl(locale, explorable ? entry.id : (entry.data.parent ?? entry.id));
    }
    case 'settlement': {
      // Settlements at a Lagrange point or in a belt are drawn around the parent body.
      const body = world.get(entry.data.body);
      const host = body?.type === 'body' ? body.data : undefined;
      const aroundParent = entry.data.lagrange !== undefined || host?.kind === 'belt';
      const view = aroundParent && host?.parent ? host.parent : entry.data.body;
      return explorerUrl(locale, view, entry.data.founded.year);
    }
    case 'probe':
      return explorerUrl(locale, 'neighborhood', entry.data.launched.year + 1);
    default:
      return undefined;
  }
}
