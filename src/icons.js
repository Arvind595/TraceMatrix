const symbols = {
  workspace:'dashboard', library:'library_books', folder:'folder_open', import:'upload_file',
  export:'download', wand:'auto_fix_high', layers:'layers', layer:'layers', board:'developer_board',
  schematic:'schema', netlist:'account_tree', sliders:'tune', undo:'undo', redo:'redo',
  select:'near_me', pan:'open_with', track:'route', via:'radio_button_checked', pad:'crop_square',
  component:'memory', pour:'pentagon', erase:'ink_eraser', grid:'grid_on', magnet:'link', eye:'visibility',
  'eye-off':'visibility_off', silk:'edit', image:'image', help:'help', 'chevron-down':'expand_more',
  'chevron-right':'chevron_right', plus:'add', minus:'remove', fit:'crop_free', mouse:'mouse',
  keyboard:'keyboard', 'check-cloud':'cloud_done', check:'check', close:'close', search:'search',
  ruler:'straighten', link:'link', file:'description', trash:'delete', refresh:'refresh',
  route:'route', arrow:'arrow_forward', back:'arrow_back', settings:'settings', edit:'edit',
};

export function icon(name,size=17) {
  const symbol=symbols[name];
  return symbol?`<span class="icon material-symbol" style="--icon-size:${size}px" aria-hidden="true">${symbol}</span>`:'';
}

export function hydrateIcons(root=document) {
  root.querySelectorAll('i[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
}
