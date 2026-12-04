import {symbolPreview} from './electrical.js';
import {button, numeric} from './shared.js';

const storageKey='tracematrix-editor-settings';
const defaults={grid:true, snap:true, gridSize:.25, resistorStyle:'ansi'};

export function savedPreferences() {
  try{
    const data=JSON.parse(localStorage.getItem(storageKey))??{};
    return {
      grid:typeof data.grid==='boolean'?data.grid:defaults.grid,
      snap:typeof data.snap==='boolean'?data.snap:defaults.snap,
      gridSize:Number.isFinite(data.gridSize)&&data.gridSize>=.005&&data.gridSize<=10?data.gridSize:defaults.gridSize,
      resistorStyle:data.resistorStyle==='iec'?'iec':defaults.resistorStyle,
    };
  }catch{return {...defaults};}
}

export function savePreferences({grid,snap,gridSize,resistorStyle}) {
  try{localStorage.setItem(storageKey,JSON.stringify({grid,snap,gridSize,resistorStyle}));}catch{
    // The editor can still use preferences for this session.
  }
}

export function resetPreferences() {
  localStorage.removeItem(storageKey);
}

export function settingsPage(state) {
  const styles=[['ansi','ANSI','Zigzag resistor'],['iec','IEC','Rectangular resistor']];
  return `<div class="settings-content">
    <header class="settings-header">
      <h1 id="settings-title" tabindex="-1">Settings</h1>
      ${button('leave-settings','Back to workspace','back')}
    </header>
    <section class="settings-card" aria-labelledby="settings-editor-title">
      <h2 id="settings-editor-title">Board editor</h2>
      <form id="editor-settings-form" class="editor-preferences">
        <label class="check-field"><input type="checkbox" name="grid" ${state.grid?'checked':''}> Show grid</label>
        <label class="check-field"><input type="checkbox" name="snap" ${state.snap?'checked':''}> Snap to grid and pads</label>
        ${numeric('gridSize','Snap spacing (mm)',state.gridSize,.005).replace('required','max="10" required')}
      </form>
      ${button('board-settings','Project name and dimensions','edit','btn compact')}
    </section>
    <section class="settings-card" aria-labelledby="settings-symbol-title">
      <h2 id="settings-symbol-title">Schematic symbols</h2>
      <fieldset id="symbol-settings" class="symbol-settings"><legend class="subtle">Schematic symbol standard and component icons</legend>
      ${styles.map(([style,title,description])=>`<label class="symbol-option">
        <input type="radio" name="resistorStyle" value="${style}" ${state.resistorStyle===style?'checked':''}>
        ${symbolPreview('resistor',style)}<span><strong>${title}</strong><small>${description}</small></span></label>`).join('')}
      </fieldset>
    </section>
    <section class="settings-card" aria-labelledby="settings-storage-title">
      <h2 id="settings-storage-title">Local storage</h2>
      <p class="subtle">TraceMatrix saves projects and preferences in this browser.</p>
      ${button('reset-storage','Reset local web cache','trash','btn danger')}
    </section>
  </div>`;
}
