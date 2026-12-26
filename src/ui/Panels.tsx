import { useState } from 'react';
import type { Manifest } from '../city/types';
import { CATEGORIES, HEIGHT_SOURCES, type Index } from '../data/schema';
import type { Layer } from '../engine/Engine';
import { RAMPS, SOURCE_COLOURS, TYPE_COLOURS, type DataKind } from '../engine/palette';

const LAYERS: [Layer, string][] = [['hdb', 'HDB buildings'], ['buildings', 'Other buildings'], ['schools', 'Schools'], ['malls', 'Shopping malls'], ['landmarks', 'Landmarks'], ['roads', 'Roads'], ['traffic', 'Moving traffic'], ['mrt', 'MRT and LRT'], ['green', 'Parks and trees'], ['water', 'Reservoirs and rivers'], ['areas', 'Planning areas'], ['labels', 'Labels']];

export function LayersPanel({ on, toggle, parts, hidden, part }: { on: Record<Layer, boolean>; toggle(l: Layer): void; parts: Manifest[]; hidden: string[]; part(id: string): void }) {
  return (
    <section className="panel pop" aria-label="Layers">
      <h3>Layers</h3>
      {LAYERS.map(([id, name]) => <label key={id} className="switch"><span>{name}</span><input type="checkbox" checked={on[id]} onChange={() => toggle(id)} /></label>)}
      {parts.map(({ id, name }) => <label key={id} className="switch"><span>{name}</span><input type="checkbox" checked={!hidden.includes(id)} onChange={() => part(id)} /></label>)}
    </section>
  );
}

export function PlacesPanel({ index, pick }: { index: Index; pick(i: number): void }) {
  const [all, setAll] = useState(false);
  const list = index.areas.map((a, i) => ({ a, i })).filter(({ a }) => all || a.blocks > 40).sort((p, q) => p.a.name.localeCompare(q.a.name));
  return (
    <section className="panel pop places" aria-label="Neighbourhoods">
      <h3>Neighbourhoods</h3>
      <div className="scroll">{list.map(({ a, i }) => <button key={a.name} onClick={() => pick(i)}><span>{a.name}</span><small>{a.blocks ? `${a.blocks} blocks` : ''}</small></button>)}</div>
      <button className="more" onClick={() => setAll(!all)}>{all ? 'Show HDB towns only' : `Show all ${index.areas.length} planning areas`}</button>
    </section>
  );
}

const DATA: [DataKind, string][] = [['year', 'Year built'], ['levels', 'Storeys'], ['type', 'Building type'], ['source', 'Height source']];
export function DataLegend({ kind, setKind }: { kind: DataKind; setKind(k: DataKind): void }) {
  const ramp = kind === 'year' || kind === 'levels' ? RAMPS[kind] : null;
  return (
    <section className="panel legend" aria-label="Data colours">
      <div className="tabs" role="tablist">{DATA.map(([k, n]) => <button key={k} role="tab" aria-selected={k === kind} onClick={() => setKind(k)}>{n}</button>)}</div>
      {ramp ? (
        <>
          <div className="ramp" style={{ background: `linear-gradient(90deg, ${ramp.stops.join(',')})` }} />
          <div className="ticks"><span>{kind === 'year' ? '1960' : '1'}</span><span>{kind === 'year' ? '1990' : '23'}</span><span>{kind === 'year' ? '2020' : '45+'}</span></div>
          {kind === 'year' && <p>HDB blocks only. Grey buildings have no year on record.</p>}
        </>
      ) : (
        <ul className="keys">{(kind === 'type' ? CATEGORIES : HEIGHT_SOURCES).map((n, i) => <li key={n}><i style={{ background: (kind === 'type' ? TYPE_COLOURS : SOURCE_COLOURS)[i] }} />{n}</li>)}</ul>
      )}
    </section>
  );
}

const REPO = 'https://github.com/ragzest/explore-sg';

export function About({ index, parts, close }: { index: Index; parts: Manifest[]; close(): void }) {
  return (
    <div className="veil" onClick={close}>
      <section className="panel about" role="dialog" aria-label="About the data" onClick={(e) => e.stopPropagation()}>
        <h2>About the data</h2>
        <p>{index.buildings.toLocaleString('en-SG')} buildings stand on their real footprints. HDB outlines, block numbers, storeys and years come from HDB’s own open data.</p>
        <p>Many private and industrial buildings have no published height. Theirs is estimated from similar buildings nearby or from the building type. Click any building to see which applies, or colour the city by height source in Data view.</p>
        <p>Facades, trees, traffic, trains, boats, ships and landmark models are stylised. Miniature view also stretches heights, more so from far away. Hills stretch with them. Realistic view uses true proportions.</p>
        <h3>Sources</h3>
        <ul>
          <li><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, ODbL, through <a href="https://overturemaps.org" target="_blank" rel="noreferrer">Overture Maps</a> {index.overture}</li>
          <li>Extra outlines in Overture: Microsoft ML Buildings, Google Open Buildings, Esri Community Maps</li>
          <li>Contains information from <a href="https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view" target="_blank" rel="noreferrer">HDB Existing Building</a> and <a href="https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view" target="_blank" rel="noreferrer">HDB Property Information</a> ({index.hdb}), accessed {index.built} from data.gov.sg under the <a href="https://data.gov.sg/open-data-licence" target="_blank" rel="noreferrer">Open Data Licence v1.0</a></li>
          <li>Hills: contour lines from <a href="https://data.gov.sg/datasets/d_10480c0b59e65663dfae1028ff4aa8bb/view" target="_blank" rel="noreferrer">SLA National Map Line</a> under the same licence. Low ground between them: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30</li>
          <li>Streets: contains information from LTA <a href="https://data.gov.sg/datasets/d_45d62178079823aea49a2a7d3d7803c7/view" target="_blank" rel="noreferrer">kerb lines</a>, <a href="https://data.gov.sg/datasets/d_fa71cc0c433275f4d2b0133358cc4fbf/view" target="_blank" rel="noreferrer">lane markings</a>, <a href="https://data.gov.sg/datasets/d_2771fb949ceea676dd3eecade3830c5b/view" target="_blank" rel="noreferrer">arrows</a>, <a href="https://data.gov.sg/datasets/d_dfd0b6e8d5e82643d8278690e576a523/view" target="_blank" rel="noreferrer">word markings</a>, <a href="https://data.gov.sg/datasets/d_44cc2bba6131f9057fb92f367eba69ed/view" target="_blank" rel="noreferrer">traffic signals</a>, <a href="https://data.gov.sg/datasets/d_ca109de3e83efdd9a10bc5f3dda70a98/view" target="_blank" rel="noreferrer">lamp posts</a>, <a href="https://data.gov.sg/datasets/d_bbf0132c7290d6838f82003972d933d5/view" target="_blank" rel="noreferrer">traffic signs</a>, <a href="https://data.gov.sg/datasets/d_b4d95c3f6955fa8ddbd81682049512e2/view" target="_blank" rel="noreferrer">guard rails</a>, <a href="https://data.gov.sg/datasets/d_97268dd70d5634bbed12c7845852ec4b/view" target="_blank" rel="noreferrer">bridges</a> and <a href="https://data.gov.sg/datasets/d_8f468b25193f64be8a16fa7d8f60f553/view" target="_blank" rel="noreferrer">cycling paths</a>, and <a href="https://data.gov.sg/datasets/d_7e8ecc485c30c0f22eb323f02b9075f1/view" target="_blank" rel="noreferrer">HDB car park outlines</a>, accessed 25 December 2026 from data.gov.sg under the same licence. Flyover heights, pavements nobody mapped and the timing of the lights are estimates</li>
          <li>Where boats can go: <a href="https://data.gov.sg/datasets/d_18bcfe0a1b8c77f9b4493cef72ffd717/view" target="_blank" rel="noreferrer">NParks Coastal and Marine Habitat Map</a>, <a href="https://data.gov.sg/datasets/d_d9d92f27221a3572202e0c167488e1f8/view" target="_blank" rel="noreferrer">URA Activity Waterbody</a> and <a href="https://data.gov.sg/datasets/d_29f066d67df3eae91df8a42f443863c8/view" target="_blank" rel="noreferrer">SLA National Map Polygon</a>, under the same licence. It is not a chart, so do not navigate by it</li>
          <li>Building uses, conservation areas and landed estates: <a href="https://data.gov.sg/datasets/d_a8c3546b26712e35021f3a681d0353ae/view" target="_blank" rel="noreferrer">URA Master Plan 2025</a>. Flat models: <a href="https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view" target="_blank" rel="noreferrer">HDB resale records</a>. Both from data.gov.sg under the same licence</li>
          <li>Heights with no record: <a href="https://sites.research.google/gr/open-buildings/temporal/" target="_blank" rel="noreferrer">Google Open Buildings 2.5D Temporal</a>, 2023, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, median per outline</li>
          <li>Buses: contains information from <a href="https://datamall.lta.gov.sg" target="_blank" rel="noreferrer">LTA DataMall</a> bus stops and bus routes, December 2026, under the same licence, by way of <a href="https://github.com/cheeaun/sgbusdata" target="_blank" rel="noreferrer">sgbusdata</a>. The roads between stops are worked out from OpenStreetMap; speeds, shelters, passengers and the bus itself are not from records</li>
          <li><a href="https://github.com/ualsg/hdb3d-data" target="_blank" rel="noreferrer">HDB 3D model</a>, NUS Urban Analytics Lab (Biljecki, 2020), used to link street codes to street names</li>
          {parts.map((p) => <li key={p.id}>{p.name}: {p.sources.map((s, i) => <span key={s.url}>{i ? '; ' : ''}<a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>, {s.publisher}, {s.date}, {s.licence}{s.credit ? `. ${s.credit}` : ''}</span>)}. {p.estimated && `Estimated: ${p.estimated}`}</li>)}
        </ul>
        <h3>Reuse</h3>
        <p>The code is <a href={REPO} target="_blank" rel="noreferrer">on GitHub</a> under the MIT License, together with the processed map data, which is under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database License</a> and the terms of the sources above. See the <a href={`${REPO}/blob/main/THIRD_PARTY_NOTICES.md`} target="_blank" rel="noreferrer">licences and notices</a>.</p>
        <p className="fine">Built {index.built}. Not an official map, not endorsed by any agency, and not for navigation. No warranty.</p>
        <button className="primary" onClick={close}>Back to the city</button>
      </section>
    </div>
  );
}
