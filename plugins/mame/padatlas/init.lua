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
	local actions = {}       -- every player input of the game that is mapped: { text, player, seq, tokens }
	local players = 1        -- how many players the game has, going by its controls and Start buttons (not its coin slots)
	local moves = {}         -- what moves each player (stick, wheel, gun...): player -> { alts, seqs, names }
	local stick_title = 'Stick'      -- what the stick's box is for in this game, and a line a player as for a button
	local stick_lines = {}
	local frame = 0           -- frames drawn, to keep a line lit for a moment after the mouse stops
	local axis_last = {}      -- a mouse or gun axis -> where it was on the last frame
	local moved_until = {}    -- player -> the frame until which their line stays lit for moving the mouse
	local said = nil         -- the last input pressed, as "what it does = each thing that does it"
	local said_until = 0
	local said_colour = 0xffff9a00
	-- One colour a player, for their line under a button and for lighting it up when they press it
	local PLAYER_COLOURS = { 0xffff2e88, 0xff00e5ff, 0xfffff000, 0xff39ff14 }
	local codes = {}         -- button number or stick way -> the controller's input codes, to see what is held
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

	-- Whether MAME is taking input from the mouse as a mouse ("mouse") or as a light gun ("lightgun")
	local function class_on(class)
		local ok, enabled = pcall(function () return manager.machine.input.device_classes[class].enabled end)
		return ok and enabled
	end

	-- Whether one alternative of a mapping can be pressed: its device is connected and MAME is listening to it
	local function usable(alt)
		return not alt:match('UNKNOWN') and (not alt:match('MOUSECODE_') or class_on('mouse'))
			and (not alt:match('GUNCODE_') or class_on('lightgun'))
	end

	-- Asks MAME what the first controller's buttons and stick do in this game
	local function read_controls()
		labels, stick, actions = {}, {}, {}
		players = 1
		moves = {}
		local inputs = {}      -- the same input of every player: "BUTTON1|standard" -> player -> { seq, tokens }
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
					if not token:match('^COIN') then
						players = math.max(players, player)
					end
					local text = name:gsub('^P%d+ ', '')
					local plain_stick = token:match('^P%d+_JOYSTICK') ~= nil
					-- A stick, wheel, spinner, trackball or gun moves the player; the stick's box is about these
					local kind = token:gsub('^P%d+_', '')
					local moving = kind:match('^JOYSTICK') or kind:match('^AD_STICK_') or kind:match('^LIGHTGUN_') or kind:match('^PADDLE')
						or kind:match('^DIAL') or kind:match('^TRACKBALL_') or kind:match('^MOUSE_') or kind:match('^POSITIONAL')
					local move
					if moving then
						moves[player] = moves[player] or { alts = {}, seqs = {}, names = {} }
						move = moves[player]
						if not plain_stick then
							-- "Lightgun X 2" is the second player's gun: the box is named "Lightgun"
							local what = text:gsub(' %d+$', ''):gsub(' [XYZ]$', '')
							move.names[what] = true
						end
					end
					for _, seqtype in ipairs({ 'standard', 'increment', 'decrement' }) do
						local held_seq = field:input_seq(seqtype)
						local seq = input:seq_to_tokens(held_seq)
						-- an analog axis is never "pressed"; the keys and buttons that push it either way are
						local digital = not (field.is_analog and seqtype == 'standard')
						-- the same input of another player has the same name once the player's number is taken off
						local same = token:gsub('^P%d+_', ''):gsub('^START%d+$', 'START'):gsub('^COIN%d+$', 'COIN') .. '|' .. seqtype
						if move and seq ~= '' and seq ~= 'NONE' then
							-- ranked up, down, left, right, so that keys are listed in that order
							local vertical = kind:match('UP$') or kind:match('DOWN$') or kind:match('_Y$') or kind:match('_V$')
							local far = kind:match('DOWN$') or kind:match('RIGHT$') or seqtype == 'increment'
							local rank = (vertical and 0 or 2) + (far and 2 or 1)
							for alt in (seq .. ' OR '):gmatch('(.-) OR ') do
								move.alts[#move.alts + 1] = { rank = rank, alt = alt }
							end
							if digital then
								move.seqs[#move.seqs + 1] = held_seq
							end
						end
						if digital then
							-- kept even when mapped to nothing, so that the player's line can say so
							inputs[same] = inputs[same] or {}
							inputs[same][player] = inputs[same][player] or { seq = held_seq, tokens = seq }
						end
						if digital and seq ~= '' and seq ~= 'NONE' then
							-- a wheel or gun axis goes two ways; a pedal only one, so it needs no sign
							local way = field.is_analog and not token:match('PEDAL')
								and (seqtype == 'increment' and ' +' or seqtype == 'decrement' and ' -') or ''
							local who = player > 1 and 'P' .. player .. ' ' or ''
							actions[#actions + 1] = { text = who .. text .. way, player = player, seq = held_seq, tokens = seq }
						end
						for code in seq:gmatch('JOYCODE_1_([%w_]+)') do
							local button = tonumber(code:match('^BUTTON(%d+)$'))
							if button then
								if not labels[button] or player < labels[button].player then
									labels[button] = { text = text, player = player, same = same }
								end
							elseif not moving then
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
		table.sort(actions, function (a, b) return a.player < b.player end)
		for _, label in pairs(labels) do
			label.players = inputs[label.same] or {}
		end
		for _, way in ipairs({ 'Left / right', 'Up / down', 'Left', 'Right', 'Up', 'Down' }) do
			if stick_seen[way] and #stick < 4 then
				stick[#stick + 1] = stick_seen[way].text
			end
		end
	end

	-- The first controller's own inputs, to show which are held: button number or stick way -> MAME's codes for it
	local STICK_WAYS = {
		left = { 'XAXIS_LEFT_SWITCH', 'HAT1LEFT' }, right = { 'XAXIS_RIGHT_SWITCH', 'HAT1RIGHT' },
		up = { 'YAXIS_UP_SWITCH', 'HAT1UP' }, down = { 'YAXIS_DOWN_SWITCH', 'HAT1DOWN' } }

	local function read_codes()
		codes = {}
		local input = manager.machine.input
		local function add(key, item)
			local ok, code = pcall(function () return input:code_from_token('JOYCODE_1_' .. item) end)
			if ok and code then
				codes[key] = codes[key] or {}
				table.insert(codes[key], code)
			end
		end
		for n = 1, layout.buttons or 12 do
			add(n, 'BUTTON' .. n)
		end
		for way, items in pairs(STICK_WAYS) do
			for _, item in ipairs(items) do
				add(way, item)
			end
		end
	end

	local function held(key)
		local input = manager.machine.input
		for _, code in ipairs(codes[key] or {}) do
			local ok, pressed = pcall(function () return input:code_pressed(code) end)
			if ok and pressed then
				return true
			end
		end
		return false
	end

	-- Whether a game input is on right now, from whichever device is mapped to it (controller, mouse, keyboard)
	local function on(seq)
		if not seq then
			return false
		end
		local input = manager.machine.input
		local ok, pressed = pcall(function () return input:seq_pressed(seq) end)
		return ok and pressed
	end

	local KEY_NAMES = {
		LCONTROL = 'Left Ctrl', RCONTROL = 'Right Ctrl', LALT = 'Left Alt', RALT = 'Right Alt',
		LSHIFT = 'Left Shift', RSHIFT = 'Right Shift', SPACE = 'Space', ENTER = 'Enter', TAB = 'Tab',
		UP = 'Up arrow', DOWN = 'Down arrow', LEFT = 'Left arrow', RIGHT = 'Right arrow' }
	local MOUSE_NAMES = { 'Mouse left click', 'Mouse right click', 'Mouse middle click' }

	-- One of MAME's input codes in plain words
	local function code_name(code)
		local pad, item = code:match('^JOYCODE_(%d+)_(.+)$')
		if pad then
			local who = pad == '1' and '' or ' (pad ' .. pad .. ')'
			local button = item:match('^BUTTON(%d+)$')
			if button then
				return 'Pad ' .. (pad == '1' and '' or pad .. ' ') .. 'button ' .. button
			end
			local way = item:match('LEFT') or item:match('RIGHT') or item:match('UP') or item:match('DOWN')
			return 'Stick ' .. (way or item):lower():gsub('_', ' ') .. who
		end
		local button = code:match('^MOUSECODE_%d+_BUTTON(%d+)$') or code:match('^GUNCODE_%d+_BUTTON(%d+)$')
		if button then
			return MOUSE_NAMES[tonumber(button)] or 'Mouse button ' .. button
		end
		local key = code:match('^KEYCODE_(.+)$')
		if key then
			local pad_key = key:match('^(.+)PAD$')      -- 0PAD, DELPAD: the number pad's keys
			if pad_key then
				return 'Numpad ' .. pad_key:sub(1, 1) .. pad_key:sub(2):lower()
			end
			return KEY_NAMES[key] or (#key == 1 and key .. ' key') or key:sub(1, 1) .. key:sub(2):lower():gsub('_', ' ') .. ' key'
		end
		return code:lower():gsub('_', ' ')
	end

	-- "Button 1 = Pad button 1 = Mouse left click = Left Ctrl": what an input does and everything that does it
	local function equals(action)
		local out, seen = { action.text }, {}
		for alt in (action.tokens .. ' OR '):gmatch('(.-) OR ') do
			local parts = {}
			for code in alt:gmatch('%S+') do
				parts[#parts + 1] = code_name(code)
			end
			local text = table.concat(parts, ' + ')
			-- the mouse is mapped as a mouse and as a gun; say it once
			-- and leave out a device that isn't connected or that MAME isn't listening to
			if text ~= '' and not seen[text] and usable(alt) then
				seen[text] = true
				out[#out + 1] = text
			end
		end
		return table.concat(out, ' = ')
	end

	local MOUSE_BUTTONS = { 'left', 'right', 'middle' }

	-- The one thing to show for a player's input: the mouse if it is in use, otherwise another
	-- controller, otherwise a key, and last the first controller's own button (the box is already at it)
	local function key_text(tokens)
		local best, rank
		for alt in (tokens .. ' OR '):gmatch('(.-) OR ') do
			if usable(alt) and alt ~= 'NONE' then
				local text, r
				local mouse, button = alt:match('^MOUSECODE_(%d+)_BUTTON(%d+)$')
				if not mouse then
					mouse, button = alt:match('^GUNCODE_(%d+)_BUTTON(%d+)$')
				end
				if mouse then
					text, r = 'Mouse ' .. (mouse == '1' and '' or mouse .. ' ') .. (MOUSE_BUTTONS[tonumber(button)] or button), 1
				else
					local parts = {}
					for code in alt:gmatch('%S+') do
						parts[#parts + 1] = code_name(code)
					end
					text = table.concat(parts, ' + ')
					r = alt:match('^JOYCODE_1_') and 4 or alt:match('^JOYCODE_') and 2 or 3
				end
				if text ~= '' and (not rank or r < rank) then
					best, rank = text, r
				end
			end
		end
		return best
	end

	-- What a player moves with, by the same order as for a button: the mouse if it is in use, otherwise
	-- another controller, otherwise the keys (up, down, left, right), and last the first controller's stick
	local function move_text(move)
		table.sort(move.alts, function (a, b) return a.rank < b.rank end)
		local best, text, keys, seen = 5, nil, {}, {}
		for _, entry in ipairs(move.alts) do
			local alt = entry.alt
			if alt ~= '' and alt ~= 'NONE' and usable(alt) then
				local mouse = alt:match('^MOUSECODE_(%d+)_') or alt:match('^GUNCODE_(%d+)_')
				local pad = alt:match('^JOYCODE_(%d+)_')
				if mouse then
					if best > 1 then
						best, text = 1, 'Mouse' .. (mouse == '1' and '' or ' ' .. mouse)
					end
				elseif pad and pad ~= '1' then
					if best > 2 then
						best, text = 2, 'Pad ' .. pad .. ' stick'
					end
				elseif alt:match('^KEYCODE_%S+$') then
					local key = code_name(alt)
					if not seen[key] then
						seen[key] = true
						keys[#keys + 1] = key
					end
					best = math.min(best, 3)
				elseif pad and best > 4 then
					best, text = 4, 'Stick'
				end
			end
		end
		if best == 3 then
			local arrows = true
			for i, key in ipairs(keys) do
				arrows = arrows and key:match(' arrow$') ~= nil
				keys[i] = key:gsub(' key$', ''):gsub(' arrow$', '')
			end
			-- "Numpad 8 2 4 6", not the word four times
			local numpad = #keys > 0
			for _, key in ipairs(keys) do
				numpad = numpad and key:match('^Numpad ') ~= nil
			end
			if numpad then
				for i, key in ipairs(keys) do
					keys[i] = key:gsub('^Numpad ', '')
				end
			end
			text = arrows and 'Arrow keys' or numpad and 'Numpad ' .. table.concat(keys, ' ') or table.concat(keys, ' ') .. ' keys'
		end
		return text, best == 1
	end

	-- Under each button's name, a line for every player of the game (up to four) who has that input: what
	-- they press for it, or a dash where nothing they can press is mapped. A game for one player with
	-- four coin slots shows one line; the other slots aren't players.
	local function read_lines()
		for _, label in pairs(labels) do
			label.lines = {}
			for player = 1, math.min(players, 4) do
				local input = label.players[player]
				if input then
					local text = key_text(input.tokens)
					label.lines[#label.lines + 1] = {
						player = player, seq = text and input.seq or nil,
						text = (players > 1 and 'P' .. player .. ' ' or '') .. (text or '-') }
				end
			end
		end

		-- The stick's box: named after what it moves in this game, with a line a player for what they move it with
		stick_title, stick_lines = 'Stick', {}
		local names = {}
		for player = 1, 4 do
			if moves[player] and #names == 0 then
				for what in pairs(moves[player].names) do
					names[#names + 1] = what
				end
			end
		end
		table.sort(names)
		if #names > 0 then
			stick_title = table.concat(names, ' / ')
		end
		for player = 1, math.min(players, 4) do
			local move = moves[player]
			if move then
				local text, mouse = move_text(move)
				-- where the line says "Mouse", the mouse's own axes, so that moving it can light the line
				local axes = {}
				for _, entry in ipairs(mouse and move.alts or {}) do
					local alt = entry.alt
					local relative = alt:match('^MOUSECODE_%d+_[XYZ]AXIS$') ~= nil
					if (relative or alt:match('^GUNCODE_%d+_[XYZ]AXIS$')) and usable(alt) then
						local ok, code = pcall(function () return manager.machine.input:code_from_token(alt) end)
						if ok and code then
							axes[#axes + 1] = { token = alt, code = code, relative = relative }
						end
					end
				end
				stick_lines[#stick_lines + 1] = {
					player = player, seqs = text and move.seqs or {}, axes = axes,
					text = (players > 1 and 'P' .. player .. ' ' or '') .. (text or '-') }
			end
		end
	end

	-- Whether a player's mouse has just moved. A mouse reports how far it moved this frame; a gun reports
	-- where it points, so that is compared with the frame before. The line stays lit for a moment after.
	local function moved(row)
		local input = manager.machine.input
		for _, axis in ipairs(row.axes) do
			local ok, value = pcall(function () return input:code_value(axis.code) end)
			if ok and value then
				local was = axis_last[axis.token]
				axis_last[axis.token] = value
				if (axis.relative and value ~= 0) or (not axis.relative and was ~= nil and value ~= was) then
					moved_until[row.player] = frame + 15
				end
			end
		end
		return (moved_until[row.player] or 0) > frame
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
		frame = frame + 1
		local ui = manager.ui
		local screen = manager.machine.render.ui_container
		local line = ui.line_height
		local left, right, bottom = 0.03, 0.97, 0.985
		-- The panel has four rows of buttons; it grows so that the tallest box (a name and a line a player) fits in a row
		local most = 0
		for _, label in pairs(labels) do
			most = math.max(most, #label.lines)
		end
		local height = math.max(0.34, line * 8.5, line * 4 * (1.5 + most * 0.95))
		height = math.min(height, bottom - line * 1.5 - 0.01)
		local top = bottom - height
		local width = right - left

		-- An arcade look: a deep purple panel in a neon edge, with a wider faint edge around it as the glow
		local glow = line * 0.12
		screen:draw_box(left - glow, top - line * 1.3 - glow, right + glow, bottom + glow, 0x60ff2ec8, 0x00000000)
		screen:draw_box(left, top - line * 1.3, right, bottom, 0xffff2ec8, 0xd0140626)
		-- The top line names what was just pressed and every input that does the same, for a couple of seconds
		for _, action in ipairs(actions) do
			if on(action.seq) then
				said, said_until, said_colour = equals(action), os.time() + 2, PLAYER_COLOURS[action.player] or 0xffff9a00
				break
			end
		end
		if said and os.time() <= said_until then
			local fits = said
			while #fits > 3 and ui:get_string_width(fits) > width - line * 0.8 do
				fits = fits:sub(1, -2)
			end
			screen:draw_text(left + line * 0.4, top - line * 1.15, fits, said_colour)
		else
			screen:draw_text(left + line * 0.4, top - line * 1.15, (layout.name or 'Controller') .. ': controls for this game', 0xff00e5ff)
		end

		-- Every control's place, so that a label can be as wide as the gap to its neighbour in the same row
		local places = { { place('stick') } }
		for n = 1, layout.buttons or 12 do
			places[#places + 1] = { place(tostring(n)) }
		end

		-- A control's box: what it does and, under that, a line for each player in their colour.
		-- A player's line fills with their colour while they press it; "pressed" lights a box that has no lines.
		local function box(px, py, text, mapped, pressed, lines)
			lines = lines or {}
			local gap = 30
			for _, other in ipairs(places) do
				local dx = math.abs(other[1] - px)
				if dx > 0.5 and math.abs(other[2] - py) < 10 and dx < gap then
					gap = dx
				end
			end
			local widest = width * gap / 100 * 0.94
			local function fit(words)
				while #words > 3 and ui:get_string_width(words) > widest - line * 0.3 do
					words = words:sub(1, -2)
				end
				return words
			end
			local fits = fit(text)
			local w = math.max(ui:get_string_width(fits) + line * 0.5, line * 1.3)
			local rows, any = {}, pressed
			for i, row in ipairs(lines) do
				local lit = on(row.seq)
				for _, seq in ipairs(row.seqs or {}) do
					lit = lit or on(seq)
				end
				if row.axes and moved(row) then
					lit = true
				end
				rows[i] = { text = fit(row.text), colour = PLAYER_COLOURS[row.player] or 0xffffffff, on = lit }
				w = math.max(w, ui:get_string_width(rows[i].text) + line * 0.5)
				any = any or rows[i].on
			end
			local step = line * 0.95
			local h = line * 1.15 + step * #rows
			local cx = math.min(math.max(left + width * px / 100, left + w / 2), right - w / 2)
			local cy = math.min(math.max(top + height * py / 100, top + h / 2), bottom - h / 2 - line * 0.1)
			local edge, fill, ink = 0x807a5a9a, 0x80241838, 0xff9a86b8
			if pressed then
				-- held right now: bright, whether or not the game uses it, so a button can be found by pressing it
				edge, fill, ink = 0xffffffff, 0xf0ff9a00, 0xff101010
			elseif mapped then
				edge, fill, ink = any and 0xffffffff or 0xffb14bff, 0xe02a0f52, 0xffffffff
			end
			if any then
				local g = line * 0.1
				screen:draw_box(cx - w / 2 - g, cy - h / 2 - g, cx + w / 2 + g, cy + h / 2 + g, 0x70ffffff, 0x00000000)
			end
			screen:draw_box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, edge, fill)
			local y = cy - h / 2 + line * 0.075
			screen:draw_text(cx - ui:get_string_width(fits) / 2, y, fits, ink)
			for i, row in ipairs(rows) do
				local ry = y + line + step * (i - 1)
				if row.on then
					screen:draw_box(cx - w / 2, ry, cx + w / 2, ry + step, row.colour, row.colour)
				end
				screen:draw_text(cx - ui:get_string_width(row.text) / 2, ry - line * 0.025, row.text, row.on and 0xff101010 or row.colour)
			end
			return cx, cy + h / 2, w, h
		end

		local sx, sy = place('stick')
		local ways = { left = held('left'), right = held('right'), up = held('up'), down = held('down') }
		local pushed = ways.left or ways.right or ways.up or ways.down
		local cx, below, w, h = box(sx, sy, stick_title, true, #stick_lines == 0 and pushed, stick_lines)
		-- a bar on each side of the stick's box that it is pushed towards
		local tx, ty, gap = line * 0.16, line * 0.2, line * 0.08
		local x0, x1, y0, y1 = cx - w / 2, cx + w / 2, below - h, below
		local bars = {
			left = { x0 - gap - tx, y0, x0 - gap, y1 }, right = { x1 + gap, y0, x1 + gap + tx, y1 },
			up = { x0, y0 - gap - ty, x1, y0 - gap }, down = { x0, y1 + gap, x1, y1 + gap + ty } }
		for way, at in pairs(bars) do
			if ways[way] then
				screen:draw_box(at[1], at[2], at[3], at[4], 0xffffffff, 0xf0ff9a00)
			end
		end
		below = below + gap * 2 + ty
		for i, text in ipairs(stick) do
			local w = ui:get_string_width(text)
			local x = math.min(math.max(cx - w / 2, left + line * 0.2), right - w - line * 0.2)
			screen:draw_text(x, below + line * (i - 1), text, 0xff00e5ff)
		end

		for n = 1, layout.buttons or 12 do
			local px, py = place(tostring(n))
			local label = labels[n]
			-- a button with players' lines lights the line of whoever presses it; any other lights up whole
			local bare = not label or #label.lines == 0
			box(px, py, label and label.text or tostring(n), label ~= nil, bare and held(n), label and label.lines)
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
				read_codes()
				read_lines()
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
		labels, actions, moves, stick_lines, said = {}, {}, {}, {}, nil      -- these hold the stopped machine's inputs
	end)
	emu.register_frame_done(frame_done)
	emu.register_menu(menu_callback, menu_populate, 'PadAtlas controls')
end

return exports
