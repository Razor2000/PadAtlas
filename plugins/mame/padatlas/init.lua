-- license:MIT
-- copyright-holders:PadAtlas contributors
--
-- Draws your controller over the game, each button labelled with what it does in the game that
-- is running. The mappings are asked of MAME itself, so they are always the ones in use.
--
-- Where the buttons are drawn comes from layouts.json beside this file, which PadAtlas writes
-- from the controller files in its config folder when it installs the plugin.
local exports = {
	name = 'padatlas',
	version = '0.1.0',
	description = 'PadAtlas controls overlay',
	license = 'MIT',
	author = { name = 'PadAtlas contributors' } }

local padatlas = exports

local stop_subscription

function padatlas.startplugin()
	local json = require('json')

	local MODES = { 'start', 'always', 'off' }
	local MODE_NAMES = { start = 'When a game starts', always = 'Always', off = 'Off' }

	local settings = { mode = 'start', seconds = 10 }
	local layouts            -- every controller PadAtlas knows, from layouts.json
	local layout             -- the one that fits the first controller MAME sees
	local labels = {}        -- button number -> { text, player }
	local stick = {}         -- what the stick drives, other than a plain joystick: list of text
	local show_until = 0
	local next_read = 0
	local started = false
	local failed = false

	local function first_path(option)
		return manager.options.entries[option]:value():match('([^;]+)')
	end

	local function read_json(path)
		local file = io.open(path, 'r')
		if not file then
			return nil
		end
		local text = file:read('a')
		file:close()
		local ok, value = pcall(json.parse, text)
		return ok and value or nil
	end

	local function settings_dir()
		return first_path('homepath') .. '/padatlas'
	end

	local function load_settings()
		local saved = read_json(settings_dir() .. '/settings.json')
		if type(saved) == 'table' then
			if MODE_NAMES[saved.mode] then
				settings.mode = saved.mode
			end
			if type(saved.seconds) == 'number' and saved.seconds >= 1 and saved.seconds <= 120 then
				settings.seconds = math.floor(saved.seconds)
			end
		end
	end

	local function save_settings()
		local dir = settings_dir()
		if not lfs.attributes(dir) then
			lfs.mkdir(dir)
		end
		local file = io.open(dir .. '/settings.json', 'w')
		if file then
			file:write(json.stringify(settings, { indent = true }))
			file:close()
		end
	end

	-- The layout whose "match" fits the most of the controller's name; "*" fits anything
	local function pick_layout(name)
		local best, fit = nil, -1
		name = name:lower()
		for _, candidate in ipairs(layouts or {}) do
			for _, match in ipairs(candidate.match or {}) do
				local f = -1
				if match == '*' then
					f = 0
				elseif name:find(match:lower(), 1, true) then
					f = #match
				end
				if f > fit then
					best, fit = candidate, f
				end
			end
		end
		return best
	end

	local function first_controller()
		local name
		pcall(function ()
			for _, dev in pairs(manager.machine.input.device_classes.joystick.devices) do
				if dev.devindex == 0 then
					name = dev.name
				end
			end
		end)
		return name
	end

	-- Asks MAME what the first controller's buttons and stick do in this game
	local function read_controls()
		labels, stick = {}, {}
		local ioport, input = manager.machine.ioport, manager.machine.input
		local stick_seen = {}
		local function add_stick(what, text, player)
			if not stick_seen[what] or player < stick_seen[what].player then
				stick_seen[what] = { text = what .. ': ' .. text, player = player }
			end
		end
		for _, port in pairs(ioport.ports) do
			for name, field in pairs(port.fields) do
				local token = ioport:input_type_to_token(field.type, field.player)
				local player = tonumber(token:match('^P(%d+)_') or token:match('^START(%d+)$') or token:match('^COIN(%d+)$'))
				if player then
					local text = name:gsub('^P%d+ ', '')
					local plain_stick = token:match('^P%d+_JOYSTICK') ~= nil
					for _, seqtype in ipairs({ 'standard', 'increment', 'decrement' }) do
						local seq = input:seq_to_tokens(field:input_seq(seqtype))
						for code in seq:gmatch('JOYCODE_1_([%w_]+)') do
							local button = tonumber(code:match('^BUTTON(%d+)$'))
							if button then
								if not labels[button] or player < labels[button].player then
									labels[button] = { text = text, player = player }
								end
							elseif not plain_stick then
								local way = code:match('LEFT') and 'Left' or code:match('RIGHT') and 'Right'
									or code:match('UP') and 'Up' or code:match('DOWN') and 'Down'
									or code:match('^XAXIS') and 'Left / right' or code:match('^YAXIS') and 'Up / down'
								if way then
									add_stick(way, text, player)
								end
							end
						end
					end
				end
			end
		end
		for _, way in ipairs({ 'Left / right', 'Up / down', 'Left', 'Right', 'Up', 'Down' }) do
			if stick_seen[way] and #stick < 4 then
				stick[#stick + 1] = stick_seen[way].text
			end
		end
	end

	local function start()
		load_settings()
		layouts = read_json(first_path('pluginspath') .. '/padatlas/layouts.json') or {}
		layout = pick_layout(first_controller() or '')
		show_until = os.time() + settings.seconds
		next_read = 0
		started = true
	end

	-- Where a control goes, in percent of the panel: where the layout puts it, or in rows along the bottom
	local function place(id)
		local at = layout.layout and layout.layout[id]
		if at then
			return at[1], at[2]
		end
		if id == 'stick' then
			return 20, 56
		end
		local k = 0
		for n = 1, tonumber(id) - 1 do
			if not (layout.layout and layout.layout[tostring(n)]) then
				k = k + 1
			end
		end
		return 42 + (k % 5) * 11, 91 - math.floor(k / 5) * 11
	end

	local function draw()
		local ui = manager.ui
		local screen = manager.machine.render.ui_container
		local line = ui.line_height
		local left, right, bottom = 0.03, 0.97, 0.985
		local height = math.max(0.34, line * 8.5)
		local top = bottom - height
		local width = right - left

		screen:draw_box(left, top - line * 1.3, right, bottom, 0xff3a4660, 0xc0101624)
		screen:draw_text(left + line * 0.4, top - line * 1.15, (layout.name or 'Controller') .. ': controls for this game', 0xffc8d2e8)

		-- Every control's place, so that a label can be as wide as the gap to its neighbour in the same row
		local places = { { place('stick') } }
		for n = 1, layout.buttons or 12 do
			places[#places + 1] = { place(tostring(n)) }
		end

		local function box(px, py, text, mapped)
			local gap = 30
			for _, other in ipairs(places) do
				local dx = math.abs(other[1] - px)
				if dx > 0.5 and math.abs(other[2] - py) < 10 and dx < gap then
					gap = dx
				end
			end
			local widest = width * gap / 100 * 0.94
			local fits = text
			while #fits > 3 and ui:get_string_width(fits) > widest - line * 0.3 do
				fits = fits:sub(1, -2)
			end
			local w = math.max(ui:get_string_width(fits) + line * 0.5, line * 1.3)
			local h = line * 1.15
			local cx = math.min(math.max(left + width * px / 100, left + w / 2), right - w / 2)
			local cy = math.min(math.max(top + height * py / 100, top + h / 2), bottom - h / 2 - line * 0.1)
			if mapped then
				screen:draw_box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, 0xff6ea8fe, 0xe01d3a6e)
				screen:draw_text(cx - ui:get_string_width(fits) / 2, cy - line / 2, fits, 0xffffffff)
			else
				screen:draw_box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, 0x80808890, 0x80202428)
				screen:draw_text(cx - ui:get_string_width(fits) / 2, cy - line / 2, fits, 0xff9098a8)
			end
			return cx, cy + h / 2
		end

		local sx, sy = place('stick')
		local cx, below = box(sx, sy, 'Stick', true)
		for i, text in ipairs(stick) do
			local w = ui:get_string_width(text)
			local x = math.min(math.max(cx - w / 2, left + line * 0.2), right - w - line * 0.2)
			screen:draw_text(x, below + line * (i - 1), text, 0xffc8d2e8)
		end

		for n = 1, layout.buttons or 12 do
			local px, py = place(tostring(n))
			local label = labels[n]
			box(px, py, label and label.text or tostring(n), label ~= nil)
		end
	end

	local function frame_done()
		if failed or not started or not layout then
			return
		end
		local now = os.time()
		local visible = settings.mode == 'always' or now < show_until
		if not visible then
			return
		end
		local ok, message = pcall(function ()
			if manager.ui.menu_active then
				return
			end
			if now >= next_read then
				-- read again every couple of seconds, so a change made in MAME's own menu shows up
				read_controls()
				next_read = now + 2
			end
			draw()
		end)
		if not ok then
			failed = true
			emu.print_error('PadAtlas overlay stopped: ' .. tostring(message))
		end
	end

	local function menu_populate()
		local mode = settings.mode
		local arrows = mode == MODES[1] and 'r' or mode == MODES[#MODES] and 'l' or 'lr'
		return {
			{ 'Show my controller\'s controls', MODE_NAMES[mode], arrows },
			{ 'Seconds shown when a game starts', tostring(settings.seconds), settings.seconds <= 1 and 'r' or settings.seconds >= 120 and 'l' or 'lr' },
			{ 'Show now', '', '' } }
	end

	local function menu_callback(index, event)
		if index == 1 and (event == 'left' or event == 'right') then
			local at = 1
			for i, mode in ipairs(MODES) do
				if mode == settings.mode then
					at = i
				end
			end
			at = math.min(math.max(at + (event == 'left' and -1 or 1), 1), #MODES)
			settings.mode = MODES[at]
			save_settings()
			return true
		elseif index == 2 and (event == 'left' or event == 'right') then
			settings.seconds = math.min(math.max(settings.seconds + (event == 'left' and -1 or 1), 1), 120)
			save_settings()
			return true
		elseif index == 3 and event == 'select' then
			show_until = os.time() + settings.seconds
			next_read = 0
			failed = false
		end
		return false
	end

	emu.register_prestart(start)
	stop_subscription = emu.add_machine_stop_notifier(function ()
		started = false
		layout = nil
	end)
	emu.register_frame_done(frame_done)
	emu.register_menu(menu_callback, menu_populate, 'PadAtlas controls')
end

return exports
