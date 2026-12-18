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
	-- Shown when a game starts, it stays until someone holds Left and Button 1, or Buttons 1 and 2,
	-- for two seconds: a press alone is part of playing. closers: each such pair of a player's inputs
	-- that this game has and that are mapped. A game with neither goes by the clock (settings.seconds).
	local HOLD = 2
	local closers = {}
	local close_hint = nil   -- how to close it, for the top line
	local closed = false
	local held_since = nil   -- when a pair was first seen held
	local read_closers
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

	-- Which of MAME's controllers is drawn: the one that drives the most of this game, player 1's
	-- controls counting for most. With two controllers plugged in, the first may be one nobody is
	-- playing with, and then nothing it showed would light up.
	local pad = 1
	-- MAME reads an Xbox controller through XInput and names its inputs its own way: Back and Start
	-- are SELECT and START, the stick clicks buttons 7 and 8, the triggers sliders and the d-pad a hat. In the order a
	-- game controller's buttons are numbered: A B X Y, the shoulders, the triggers, back, start, the clicks, the d-pad.
	local xinput = false
	local XINPUT_ITEMS = { 'BUTTON1', 'BUTTON2', 'BUTTON3', 'BUTTON4', 'BUTTON5', 'BUTTON6', 'SLIDER1_NEG_SWITCH', 'SLIDER2_NEG_SWITCH',
		'SELECT', 'START', 'BUTTON7', 'BUTTON8', 'HAT1UP', 'HAT1DOWN', 'HAT1LEFT', 'HAT1RIGHT' }
	local XINPUT_NAMES = { 'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'D up', 'D down', 'D left', 'D right' }
	-- How far the stick is pushed is shown where the game takes the stick itself, not just its four
	-- ways as switches: a wheel or a paddle on the stick's axis. axis: 'x' or 'y' -> that axis's code.
	local analog = {}
	local analog_used = {}   -- 'x' or 'y' -> whether this game takes that axis of the drawn controller

	-- MAME's name for button n of the controller drawn, and the button one of its names is
	local function item_of(n)
		if xinput then
			return XINPUT_ITEMS[n]
		end
		return 'BUTTON' .. n
	end

	local function button_of(item)
		if not xinput then
			return tonumber(item:match('^BUTTON(%d+)$'))
		end
		for n, name in ipairs(XINPUT_ITEMS) do
			-- a trigger pulled part of the way (a pedal) is the same button as the trigger pressed
			if name == item or name == item .. '_SWITCH' then
				return n
			end
		end
		return nil
	end

	-- Whether controller n has an input of that name: MAME answers "unknown" for one it hasn't
	local function has_item(n, item)
		local input = manager.machine.input
		local token = 'JOYCODE_' .. n .. '_' .. item
		local ok, back = pcall(function () return input:code_to_token(input:code_from_token(token)) end)
		return ok and back == token
	end

	local function controller_name(n)
		local name
		pcall(function ()
			for _, dev in pairs(manager.machine.input.device_classes.joystick.devices) do
				if dev.devindex == n - 1 then
					name = dev.name
				end
			end
		end)
		return name
	end

	local function pick_pad()
		local score = {}
		local ioport, input = manager.machine.ioport, manager.machine.input
		for _, port in pairs(ioport.ports) do
			for _, field in pairs(port.fields) do
				local token = ioport:input_type_to_token(field.type, field.player)
				local player = tonumber(token:match('^P(%d+)_') or token:match('^START(%d+)$') or token:match('^COIN(%d+)$'))
				if player then
					for n, item in input:seq_to_tokens(field:input_seq('standard')):gmatch('JOYCODE_(%d+)_([%w_]+)') do
						if not item:match('^UNKNOWN') then
							score[tonumber(n)] = (score[tonumber(n)] or 0) + (player == 1 and 100 or 1)
						end
					end
				end
			end
		end
		local best = 1
		for n, points in pairs(score) do
			if points > (score[best] or 0) or (points == score[best] and n < best) then
				best = n
			end
		end
		if best ~= pad or not layout then
			pad = best
			layout = pick_layout(controller_name(pad) or '') or layout
		end
		xinput = has_item(pad, 'START') and has_item(pad, 'SELECT') and not has_item(pad, 'BUTTON9')
	end

	-- Asks MAME what the drawn controller's buttons and stick do in this game
	local function read_controls()
		labels, stick, actions = {}, {}, {}
		analog_used = {}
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
							for axis, item in pairs({ x = 'XAXIS', y = 'YAXIS' }) do
								if (' ' .. seq .. ' '):find(' JOYCODE_' .. pad .. '_' .. item .. ' ', 1, true) then
									analog_used[axis] = true
								end
							end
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
						for code in seq:gmatch('JOYCODE_' .. pad .. '_([%w_]+)') do
							local button = button_of(code)
							if button then
								if not labels[button] or player < labels[button].player then
									-- analog: the game takes how far a trigger is pulled, not just whether it is
									labels[button] = { text = text, player = player, same = same, analog = not digital and code:match('^SLIDER') ~= nil }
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
		read_closers(inputs)
	end

	-- The drawn controller's own inputs, to show which are held: button number or stick way -> MAME's codes for it
	local STICK_WAYS = {
		left = { 'XAXIS_LEFT_SWITCH', 'HAT1LEFT' }, right = { 'XAXIS_RIGHT_SWITCH', 'HAT1RIGHT' },
		up = { 'YAXIS_UP_SWITCH', 'HAT1UP' }, down = { 'YAXIS_DOWN_SWITCH', 'HAT1DOWN' } }

	local function read_codes()
		codes = {}
		local input = manager.machine.input
		local function add(key, item)
			local ok, code = pcall(function () return input:code_from_token('JOYCODE_' .. pad .. '_' .. item) end)
			if ok and code then
				codes[key] = codes[key] or {}
				table.insert(codes[key], code)
			end
		end
		for n = 1, layout.buttons or 12 do
			if item_of(n) then
				add(n, item_of(n))
			end
		end
		for way, items in pairs(STICK_WAYS) do
			for _, item in ipairs(items) do
				-- an Xbox controller's d-pad has boxes of its own where the layout draws them
				if not (xinput and item:match('^HAT') and (layout.buttons or 12) >= 16) then
					add(way, item)
				end
			end
		end
		-- the stick's own axes, where the game takes them (read_controls), to show how far it is pushed
		analog = {}
		for axis, item in pairs({ x = 'XAXIS', y = 'YAXIS' }) do
			if analog_used[axis] and has_item(pad, item) then
				local ok, code = pcall(function () return input:code_from_token('JOYCODE_' .. pad .. '_' .. item) end)
				if ok and code then
					analog[axis] = code
				end
			end
		end
	end

	-- The pairs of inputs that close the overlay when held, from every player's inputs as read_controls found them
	read_closers = function (inputs)
		closers = {}
		local function mapped(same, player)
			local input = inputs[same .. '|standard'] and inputs[same .. '|standard'][player]
			return input and input.tokens ~= '' and input.tokens ~= 'NONE' and input.seq or nil
		end
		local left, both = false, false
		for player = 1, 4 do
			local first = mapped('BUTTON1', player)
			local way, second = mapped('JOYSTICK_LEFT', player), mapped('BUTTON2', player)
			if first and way then
				closers[#closers + 1] = { first, way }
				left = true
			end
			if first and second then
				closers[#closers + 1] = { first, second }
				both = true
			end
		end
		close_hint = left and both and 'Hold Left + Button 1, or Buttons 1 + 2, to close'
			or left and 'Hold Left + Button 1 to close' or both and 'Hold Buttons 1 + 2 to close' or nil
	end

	-- Seconds that keep counting whatever the game's speed, or while it is paused
	local function clock()
		local ok, ticks = pcall(function () return emu.osd_ticks() / emu.osd_ticks_per_second() end)
		return ok and ticks or os.time()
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
		local num, item = code:match('^JOYCODE_(%d+)_(.+)$')
		if num then
			-- the drawn controller's own: by the name on the button where it has one
			local own = tonumber(num) == pad
			local at = own and button_of(item)
			local named = at and (layout and layout.labels and layout.labels[tostring(at)] or xinput and XINPUT_NAMES[at])
			if named then
				return named
			end
			local who = own and '' or ' (pad ' .. num .. ')'
			local button = item:match('^BUTTON(%d+)$')
			if button then
				return 'Pad ' .. (own and '' or num .. ' ') .. 'button ' .. button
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
					r = alt:match('^JOYCODE_' .. pad .. '_') and 4 or alt:match('^JOYCODE_') and 2 or 3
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
				local num = alt:match('^JOYCODE_(%d+)_')
				if mouse then
					if best > 1 then
						best, text = 1, 'Mouse' .. (mouse == '1' and '' or ' ' .. mouse)
					end
				elseif num and tonumber(num) ~= pad then
					if best > 2 then
						best, text = 2, 'Pad ' .. num .. ' stick'
					end
				elseif alt:match('^KEYCODE_%S+$') then
					local key = code_name(alt)
					if not seen[key] then
						seen[key] = true
						keys[#keys + 1] = key
					end
					best = math.min(best, 3)
				elseif num and best > 4 then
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
		pad, xinput = 1, false
		layout = pick_layout(first_controller() or '')
		show_until = os.time() + settings.seconds
		closed, held_since, closers, close_hint = false, nil, {}, nil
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
		-- Buttons this game doesn't use are kept out of the way, small, in a strip along the bottom
		local used, spare = {}, {}
		for n = 1, layout.buttons or 12 do
			table.insert(labels[n] and used or spare, n)
		end
		local strip = #spare > 0 and line * 1.3 or 0
		-- The panel has four rows of buttons; it grows so that the tallest box (a name and a line a player) fits in a row
		local most = 0
		for _, label in pairs(labels) do
			most = math.max(most, #label.lines)
		end
		local height = math.max(0.34, line * 8.5, line * 4 * (1.5 + most * 0.95)) + strip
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
		if said and os.time() <= said_until and not held_since then
			local fits = said
			while #fits > 3 and ui:get_string_width(fits) > width - line * 0.8 do
				fits = fits:sub(1, -2)
			end
			screen:draw_text(left + line * 0.4, top - line * 1.15, fits, said_colour)
		else
			local title = (layout.name or 'Controller') .. ': controls for this game'
			if settings.mode == 'start' and close_hint then
				title = held_since and 'Keep holding to close' or close_hint
			end
			screen:draw_text(left + line * 0.4, top - line * 1.15, title, 0xff00e5ff)
		end

		-- Every control's place, so that a label can be as wide as the gap to its neighbour in the same row
		local places = { { place('stick') } }
		for _, n in ipairs(used) do
			places[#places + 1] = { place(tostring(n)) }
		end

		-- A control's box: what it does and, under that, a line for each player in their colour.
		-- A player's line fills with their colour while they press it; "pressed" lights a box that has no lines.
		-- at: where its middle goes once the boxes have been moved apart; dry: measure it, draw nothing
		local function box(px, py, text, mapped, pressed, lines, at, dry)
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
			local cy = math.min(math.max(top + (height - strip) * py / 100, top + h / 2), bottom - strip - h / 2 - line * 0.1)
			if at then
				cx, cy = at[1], at[2]
			end
			if dry then
				return cx, cy + h / 2, w, h
			end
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
		-- How far it is pushed each way: 1 for a way that is on, and up to 3 where the game takes the
		-- stick's own axis, so a wheel on the stick shows right, more right and hard right
		local function reach(axis, negative, positive)
			local code = analog[axis]
			if not code then
				return held(negative) and 1 or 0, held(positive) and 1 or 0
			end
			local ok, value = pcall(function () return manager.machine.input:code_value(code) end)
			value = ok and value or 0
			local part = math.abs(value) / 65536
			local steps = part >= 0.85 and 3 or part >= 0.5 and 2 or part >= 0.15 and 1 or 0
			return value < 0 and steps or 0, value > 0 and steps or 0
		end
		local ways = {}
		ways.left, ways.right = reach('x', 'left', 'right')
		ways.up, ways.down = reach('y', 'up', 'down')
		local pushed = ways.left + ways.right + ways.up + ways.down > 0
		local tx, ty, gap = line * 0.16, line * 0.2, line * 0.08
		-- The boxes go where the layout puts their buttons, and then any that overlap are moved apart:
		-- a box with a line a player is wider and taller than a button. Room is kept for the bars
		-- beside the stick and under a trigger.
		local items = { { key = 'stick', px = sx, py = sy, text = stick_title, lines = stick_lines, padx = (tx + gap) * 3, pady = (ty + gap) * 3 } }
		for _, n in ipairs(used) do
			local px, py = place(tostring(n))
			items[#items + 1] = { key = n, px = px, py = py, text = labels[n].text, lines = labels[n].lines,
				padx = 0, pady = labels[n].analog and (ty + gap) * 3 or 0 }
		end
		for _, item in ipairs(items) do
			local bx, under, bw, bh = box(item.px, item.py, item.text, true, false, item.lines, nil, true)
			item.x, item.y, item.w, item.h = bx, under - bh / 2, bw + item.padx * 2, bh + item.pady * 2
		end
		local floor = bottom - strip - line * 0.1
		for _ = 1, 40 do
			local shifted = false
			for i = 1, #items do
				for j = i + 1, #items do
					local a, b = items[i], items[j]
					local ox = (a.w + b.w) / 2 + line * 0.15 - math.abs(b.x - a.x)
					local oy = (a.h + b.h) / 2 + line * 0.15 - math.abs(b.y - a.y)
					if ox > 0 and oy > 0 then
						shifted = true
						-- apart by the shorter way, half each
						if oy <= ox then
							local sign = b.y >= a.y and 1 or -1
							a.y, b.y = a.y - sign * oy / 2, b.y + sign * oy / 2
						else
							local sign = b.x >= a.x and 1 or -1
							a.x, b.x = a.x - sign * ox / 2, b.x + sign * ox / 2
						end
					end
				end
			end
			for _, item in ipairs(items) do
				item.x = math.min(math.max(item.x, left + item.w / 2), right - item.w / 2)
				item.y = math.min(math.max(item.y, top + item.h / 2), floor - item.h / 2)
			end
			if not shifted then
				break
			end
		end
		local spots = {}
		for _, item in ipairs(items) do
			spots[item.key] = { item.x, item.y }
		end

		local cx, below, w, h = box(sx, sy, stick_title, true, #stick_lines == 0 and pushed, stick_lines, spots.stick)
		-- a bar on each side of the stick's box that it is pushed towards, and more of them the further it is
		local x0, x1, y0, y1 = cx - w / 2, cx + w / 2, below - h, below
		local bars = {
			left = { x0 - gap - tx, y0, x0 - gap, y1 }, right = { x1 + gap, y0, x1 + gap + tx, y1 },
			up = { x0, y0 - gap - ty, x1, y0 - gap }, down = { x0, y1 + gap, x1, y1 + gap + ty } }
		for way, at in pairs(bars) do
			local dx = way == 'left' and -(tx + gap) or way == 'right' and (tx + gap) or 0
			local dy = way == 'up' and -(ty + gap) or way == 'down' and (ty + gap) or 0
			for i = 0, ways[way] - 1 do
				screen:draw_box(at[1] + dx * i, at[2] + dy * i, at[3] + dx * i, at[4] + dy * i, 0xffffffff, 0xf0ff9a00)
			end
		end
		below = below + gap * 2 + ty + (analog.y and (ty + gap) * 2 or 0)
		for i, text in ipairs(stick) do
			local w = ui:get_string_width(text)
			local x = math.min(math.max(cx - w / 2, left + line * 0.2), right - w - line * 0.2)
			screen:draw_text(x, below + line * (i - 1), text, 0xff00e5ff)
		end

		for _, n in ipairs(used) do
			local px, py = place(tostring(n))
			local label = labels[n]
			-- a button with players' lines lights the line of whoever presses it; any other lights up whole
			local bare = #label.lines == 0
			local bx, under, bw = box(px, py, label.text, true, bare and held(n), label.lines, spots[n])
			-- A trigger the game takes as itself (a pedal): bars under its box, more of them the further
			-- it is pulled, as beside the stick. MAME reads it as a slider that goes below nought.
			if label.analog and xinput and (n == 7 or n == 8) then
				local ok, value = pcall(function ()
					return manager.machine.input:code_value(manager.machine.input:code_from_token('JOYCODE_' .. pad .. '_SLIDER' .. (n - 6)))
				end)
				local part = ok and math.max(-value, 0) / 65536 or 0
				local steps = part >= 0.85 and 3 or part >= 0.5 and 2 or part >= 0.15 and 1 or 0
				for i = 0, steps - 1 do
					local y = under + gap + (ty + gap) * i
					screen:draw_box(bx - bw / 2, y, bx + bw / 2, y + ty, 0xffffffff, 0xf0ff9a00)
				end
			end
		end

		-- The rest in a strip along the bottom, by name only: each still lights while it is held, so a
		-- button can be found by pressing it
		if #spare > 0 then
			local x, y = left + line * 0.4, bottom - strip + line * 0.1
			local note = 'Not used:'
			screen:draw_text(x, y, note, 0xff9a86b8)
			x = x + ui:get_string_width(note) + line * 0.4
			for _, n in ipairs(spare) do
				local name = layout.labels and layout.labels[tostring(n)] or xinput and XINPUT_NAMES[n] or tostring(n)
				local cw = ui:get_string_width(name) + line * 0.4
				if x + cw > right - line * 0.2 then
					break
				end
				local lit = held(n)
				screen:draw_box(x, y, x + cw, y + line * 1.05, lit and 0xffffffff or 0x807a5a9a, lit and 0xf0ff9a00 or 0x80241838)
				screen:draw_text(x + line * 0.2, y + line * 0.02, name, lit and 0xff101010 or 0xff9a86b8)
				x = x + cw + line * 0.2
			end
		end
	end

	local function frame_done()
		if failed or not started or not layout then
			return
		end
		local now = os.time()
		-- When a game starts: until a closing pair has been held, or by the clock in a game that has none
		local visible = settings.mode == 'always'
			or (settings.mode == 'start' and not closed and (#closers > 0 or next_read == 0 or now < show_until))
		if not visible then
			return
		end
		local ok, message = pcall(function ()
			if manager.ui.menu_active then
				return
			end
			if now >= next_read then
				-- read again every couple of seconds, so a change made in MAME's own menu shows up
				pick_pad()
				read_controls()
				read_codes()
				read_lines()
				next_read = now + 2
			end
			if settings.mode == 'start' then
				local holding = false
				for _, pair in ipairs(closers) do
					if on(pair[1]) and on(pair[2]) then
						holding = true
						break
					end
				end
				if not holding then
					held_since = nil
				elseif not held_since then
					held_since = clock()
				elseif clock() - held_since >= HOLD then
					closed, held_since = true, nil
					emu.print_verbose('PadAtlas overlay closed: held for ' .. HOLD .. ' seconds')
					return
				end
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
			{ 'Seconds shown, in a game with no buttons to close it', tostring(settings.seconds), settings.seconds <= 1 and 'r' or settings.seconds >= 120 and 'l' or 'lr' },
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
			closed, held_since = false, nil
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
