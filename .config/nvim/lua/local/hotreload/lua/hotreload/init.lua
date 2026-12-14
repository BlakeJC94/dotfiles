local M = {}
local watchers = {}
local setup_done = false

local function disk_version(path)
    local stat = vim.uv.fs_stat(path)
    if not stat then
        return nil
    end
    return string.format("%s:%s:%s:%s", stat.ino or "", stat.size, stat.mtime.sec, stat.mtime.nsec or 0)
end

local function stop(buf)
    local state = watchers[buf]
    if state then
        watchers[buf] = nil
        state.watcher:stop()
        state.watcher:close()
        pcall(vim.api.nvim_del_augroup_by_id, state.augroup)
    end
    if vim.api.nvim_buf_is_valid(buf) then
        vim.b[buf].hotreload_external_change = nil
    end
end

local function process_change(buf, state)
    if watchers[buf] ~= state or not vim.api.nvim_buf_is_valid(buf) then
        return
    end
    if disk_version(state.path) == state.known_disk_version then
        state.waiting_for_insert = false
        return
    end
    if vim.api.nvim_get_mode().mode:sub(1, 1) == "i" then
        state.waiting_for_insert = true
        return
    end

    state.waiting_for_insert = false
    if vim.bo[buf].modified then
        vim.b[buf].hotreload_external_change = true
        if not state.warned then
            state.warned = true
            vim.notify(
                "File changed on disk; hot reload paused. Save or reload manually to resolve.",
                vim.log.levels.WARN
            )
        end
        return
    end

    local undofile = vim.bo[buf].undofile
    vim.bo[buf].undofile = false
    local ok, reload_err = pcall(vim.api.nvim_buf_call, buf, function()
        vim.cmd("checktime")
    end)
    vim.bo[buf].undofile = undofile
    if not ok then
        vim.notify("Could not hot reload file: " .. tostring(reload_err), vim.log.levels.WARN)
        return
    end
    state.known_disk_version = disk_version(state.path)
    state.warned = false
    vim.b[buf].hotreload_external_change = nil
end

local function start(buf)
    if watchers[buf] or not vim.api.nvim_buf_is_valid(buf) then
        return
    end

    local name = vim.api.nvim_buf_get_name(buf)
    if name == "" then
        return
    end

    local path = vim.fs.normalize(vim.fn.fnamemodify(name, ":p"))
    local directory = vim.fs.dirname(path)
    local filename = vim.fs.basename(path)
    local watcher = vim.uv.new_fs_event()
    local state = {
        watcher = watcher,
        path = path,
        known_disk_version = disk_version(path),
        pending = false,
        waiting_for_insert = false,
        warned = false,
    }

    local started, err = watcher:start(directory, {}, function(watch_err, changed_name)
        if watch_err then
            vim.schedule(function()
                if watchers[buf] == state then
                    vim.notify("Hotreload watcher error: " .. tostring(watch_err), vim.log.levels.WARN)
                end
            end)
            return
        end
        if changed_name and changed_name ~= filename then
            return
        end

        vim.schedule(function()
            if watchers[buf] ~= state or state.pending or not vim.api.nvim_buf_is_valid(buf) then
                return
            end
            state.pending = true
            vim.defer_fn(function()
                state.pending = false
                if watchers[buf] ~= state or not vim.api.nvim_buf_is_valid(buf) then
                    return
                end
                process_change(buf, state)
            end, 100)
        end)
    end)

    if not started then
        watcher:close()
        vim.notify("Could not watch " .. path .. ": " .. tostring(err), vim.log.levels.WARN)
        return
    end

    watchers[buf] = state
    state.augroup = vim.api.nvim_create_augroup("HotreloadBuf" .. buf, { clear = true })
    vim.api.nvim_create_autocmd({ "BufReadPost", "BufWritePost" }, {
        buffer = buf,
        group = state.augroup,
        callback = function()
            if watchers[buf] == state then
                state.known_disk_version = disk_version(path)
                state.waiting_for_insert = false
                state.warned = false
                vim.b[buf].hotreload_external_change = nil
            end
        end,
    })
    vim.api.nvim_create_autocmd("BufWipeout", {
        buffer = buf,
        group = state.augroup,
        once = true,
        callback = function()
            stop(buf)
        end,
    })
end

function M.setup()
    if setup_done then
        return
    end
    setup_done = true

    local group = vim.api.nvim_create_augroup("Hotreload", { clear = true })
    vim.api.nvim_create_autocmd("InsertLeave", {
        group = group,
        callback = function()
            for buf, state in pairs(watchers) do
                if state.waiting_for_insert then
                    vim.schedule(function()
                        process_change(buf, state)
                    end)
                end
            end
        end,
    })

    vim.api.nvim_create_user_command("Hotreload", function(args)
        local buf = vim.api.nvim_get_current_buf()
        if args.args == "on" then
            start(buf)
        elseif args.args == "off" then
            stop(buf)
        else
            vim.notify("Usage: :Hotreload on|off", vim.log.levels.ERROR)
        end
    end, {
        nargs = 1,
        complete = function()
            return { "on", "off" }
        end,
        desc = "Toggle external file hot reload for the current buffer",
    })

    vim.api.nvim_create_autocmd("FileType", {
        pattern = "markdown",
        callback = function(args)
            if vim.b[args.buf].hotreload_default_initialized then
                return
            end
            vim.b[args.buf].hotreload_default_initialized = true
            start(args.buf)
        end,
    })

    for _, buf in ipairs(vim.api.nvim_list_bufs()) do
        if vim.api.nvim_buf_is_loaded(buf) and vim.bo[buf].filetype == "markdown" then
            vim.b[buf].hotreload_default_initialized = true
            start(buf)
        end
    end
end

return M
