vim.opt_local.formatoptions:append("r")

vim.api.nvim_create_user_command("RuffFixAll", function()
    vim.lsp.buf.code_action({
        context = { only = { "source.fixAll.ruff" } },
        apply = true,
    })
end, { desc = "Run `ruff check --fix` on current buffer" })

-- Dictionary to Keyword arguments
local function dtk(line1, line2)
    vim.cmd(string.format('%d,%ds/^\\(\\s*\\)"\\(.*\\)"\\s*:\\s*\\(.*\\),\\s*$/\\1\\2=\\3,/', line1, line2))
end
vim.api.nvim_create_user_command("DTK", function(opts)
    dtk(opts.line1, opts.line2)
end, {
    range = true,
})

-- Keyword arguments to Dictionary
local function ktd(line1, line2)
    vim.cmd(string.format('%d,%ds/^\\(\\s*\\)\\(.*\\)\\s*=\\s*\\(.*\\)\\s*$/\\1"\\2": \\3,/', line1, line2))
end
vim.api.nvim_create_user_command("KTD", function(opts)
    ktd(opts.line1, opts.line2)
end, {
    range = true,
})

-- Marimo notebooks are detected by content, not by file extension, so
-- ordinary Python files are untouched. The generated header starts with
-- `import marimo`, optionally after blank/comment lines.
local function is_marimo_notebook(buf)
    local lines = vim.api.nvim_buf_get_lines(buf, 0, 10, false)
    for _, line in ipairs(lines) do
        if line:match("^%s*$") or line:match("^%s*#") then
            -- Skip blank and comment lines.
        elseif line:match("^%s*import%s+marimo%s*$") or line:match("^%s*import%s+marimo%s+") then
            return true
        end
    end
    return false
end

-- Reload a marimo notebook when `marimo edit --watch` rewrites it. A
-- persistent libuv watcher on the parent directory catches rewrites at any
-- latency; a rewrite is a full-file write with a fresh inode/size/mtime.
local function watch_marimo_reload(buf)
    if vim.b[buf].marimo_reload_watcher then
        return
    end

    local path = vim.fs.normalize(vim.api.nvim_buf_get_name(buf))
    if path == "" then
        return
    end

    local filename = vim.fs.basename(path)
    local directory = vim.fs.dirname(path)
    local watcher = vim.uv.new_fs_event()
    local pending = false
    local warned = false

    local function disk_version()
        local stat = vim.uv.fs_stat(path)
        if not stat then
            return nil
        end
        return string.format("%s:%s:%s:%s", stat.ino or "", stat.size, stat.mtime.sec, stat.mtime.nsec or 0)
    end

    local known_disk_version = disk_version()

    local function remember_disk_version()
        known_disk_version = disk_version()
        warned = false
    end

    local started, err = watcher:start(directory, {}, function(watch_err, changed_name)
        if watch_err then
            vim.schedule(function()
                vim.notify("Marimo watcher error: " .. tostring(watch_err), vim.log.levels.WARN)
            end)
            return
        end
        if changed_name and changed_name ~= filename then
            return
        end

        vim.schedule(function()
            if pending or not vim.api.nvim_buf_is_valid(buf) then
                return
            end
            pending = true
            vim.defer_fn(function()
                pending = false
                if not vim.api.nvim_buf_is_valid(buf) then
                    return
                end
                if disk_version() == known_disk_version then
                    return
                end
                if vim.bo[buf].modified then
                    if not warned then
                        warned = true
                        vim.notify(
                            "Marimo notebook changed on disk; reload paused. Save or reload manually to resolve.",
                            vim.log.levels.WARN
                        )
                    end
                    return
                end
                -- 'checktime' does not autoread under this config, so reload
                -- explicitly. An external reload invalidates the old undo tree:
                -- don't persist it, and restore the window view afterwards.
                local undofile = vim.bo[buf].undofile
                vim.bo[buf].undofile = false
                local win = vim.fn.bufwinid(buf)
                local ok, reload_err
                if win ~= -1 then
                    local view = vim.api.nvim_win_call(win, function()
                        return vim.fn.winsaveview()
                    end)
                    ok, reload_err = pcall(vim.api.nvim_win_call, win, function()
                        vim.cmd("edit!")
                    end)
                    if ok then
                        pcall(vim.api.nvim_win_call, win, function()
                            vim.fn.winrestview(view)
                        end)
                    end
                else
                    ok, reload_err = pcall(vim.api.nvim_buf_call, buf, function()
                        vim.cmd("edit!")
                    end)
                end
                vim.bo[buf].undofile = undofile
                if not ok then
                    vim.notify("Could not reload marimo notebook: " .. tostring(reload_err), vim.log.levels.WARN)
                    return
                end
                known_disk_version = disk_version()
            end, 100)
        end)
    end)

    if not started then
        watcher:close()
        vim.notify("Could not watch " .. directory .. ": " .. tostring(err), vim.log.levels.WARN)
        return
    end

    vim.b[buf].marimo_reload_watcher = true
    vim.api.nvim_create_autocmd({ "BufReadPost", "BufWritePost" }, {
        buffer = buf,
        callback = remember_disk_version,
    })
    vim.api.nvim_create_autocmd("BufWipeout", {
        buffer = buf,
        once = true,
        callback = function()
            watcher:stop()
            watcher:close()
        end,
    })
end

-- Arborist starts treesitter highlighting and clears 'syntax' after this
-- ftplugin runs, so re-apply the marimo conceals on every read of a marimo
-- buffer. Register once; the buffer flag keeps the check cheap for other files.
if not vim.g.marimo_conceal_autocmd then
    vim.g.marimo_conceal_autocmd = true
    vim.api.nvim_create_autocmd("BufReadPost", {
        callback = function(args)
            if vim.b[args.buf].marimo_notebook then
                vim.bo[args.buf].syntax = "marimo"
            end
        end,
    })
end

local marimo_buf = vim.api.nvim_get_current_buf()
if is_marimo_notebook(marimo_buf) then
    vim.b[marimo_buf].marimo_notebook = true
    -- Fully hide cell boilerplate. 'concealcursor=nc' keeps it hidden while
    -- moving and reveals it while inserting or selecting (see :h concealcursor).
    vim.opt_local.conceallevel = 2
    vim.opt_local.concealcursor = "nc"
    vim.bo[marimo_buf].syntax = "marimo"
    watch_marimo_reload(marimo_buf)
    -- The FileType-time assignment above is cleared by arborist; apply again
    -- once the current read (and arborist's hook) has finished.
    vim.schedule(function()
        if vim.api.nvim_buf_is_valid(marimo_buf) then
            vim.bo[marimo_buf].syntax = "marimo"
        end
    end)
end

-- Canva-specific linewidth
local root = vim.fs.normalize(vim.fn.expand("~/Workspace/repos/canva"))
local file = vim.fs.normalize(vim.api.nvim_buf_get_name(0))
if vim.startswith(file, root .. "/") then
  vim.opt_local.textwidth = 100
end
