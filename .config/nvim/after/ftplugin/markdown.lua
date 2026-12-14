vim.opt_local.formatoptions:remove("tc")
vim.opt_local.foldlevel = 99
vim.opt_local.conceallevel = 1

-- Treat backslash commands as words so they can expand on a delimiter.
vim.opt_local.iskeyword:append("\\")
vim.cmd([[inoreabbrev <buffer> <expr> \log '* ' . strftime('%H%M')[:2] . '0']])
vim.cmd([[inoreabbrev <buffer> \todo * [ ] **TODO**]])
vim.cmd([[inoreabbrev <buffer> \comment * **COMMENT**]])
vim.cmd([[inoreabbrev <buffer> \idea * **IDEA**:]])
vim.cmd([[inoreabbrev <buffer> \question * **QUESTION**]])
vim.cmd([[inoreabbrev <buffer> \answer * **ANSWER**]])
vim.cmd([[inoreabbrev <buffer> \action * **ACTION**]])
vim.cmd([[inoreabbrev <buffer> \note * **NOTE**]])

vim.opt_local.tabstop = 4
vim.opt_local.softtabstop = 4
vim.opt_local.shiftwidth = 4

-- Treesitter folds
vim.wo.foldmethod = "expr"
vim.wo.foldexpr = "v:lua.vim.treesitter.foldexpr()"

local buf = vim.api.nvim_get_current_buf()
local notes_dir = vim.fs.normalize(vim.fn.expand("~/Workspace/field-notes"))
local notes_prefix = notes_dir:gsub("/$", "") .. "/"
local path = vim.fs.normalize(vim.fn.fnamemodify(vim.api.nvim_buf_get_name(buf), ":p"))

if path:sub(1, #notes_prefix) == notes_prefix and not vim.b[buf].field_notes_autosave_timer then
    local autosave = vim.uv.new_timer()
    local external_change = false
    local autosave_pending = false
    local group = vim.api.nvim_create_augroup("FieldNotesAutosave" .. buf, { clear = true })

    local function get_disk_version()
        local stat = vim.uv.fs_stat(path)
        if not stat then
            return nil
        end
        return string.format("%s:%s:%s:%s", stat.ino or "", stat.size, stat.mtime.sec, stat.mtime.nsec or 0)
    end

    local known_disk_version = get_disk_version()

    local function remember_disk_version()
        known_disk_version = get_disk_version()
        external_change = false
        autosave_pending = false
    end

    local function pause_autosave()
        if not external_change then
            external_change = true
            vim.notify(
                "Field note changed on disk; autosave paused. Save or reload manually to resolve.",
                vim.log.levels.WARN
            )
        end
    end

    local function save_if_safe()
        if not vim.api.nvim_buf_is_valid(buf) then
            return
        end
        if vim.b[buf].hotreload_external_change then
            autosave_pending = false
            pause_autosave()
            return
        end
        local current_disk_version = get_disk_version()
        if not vim.bo[buf].modified then
            autosave_pending = false
            if not external_change then
                known_disk_version = current_disk_version
            end
            return
        end
        if current_disk_version ~= known_disk_version then
            autosave_pending = false
            pause_autosave()
            return
        end
        if external_change then
            autosave_pending = false
            return
        end
        if vim.api.nvim_get_mode().mode:sub(1, 1) == "i" then
            autosave_pending = true
            return
        end

        autosave_pending = false
        local was_autosaving = vim.b[buf].field_notes_autosaving
        vim.b[buf].field_notes_autosaving = true
        local ok, write_err = pcall(function()
            vim.api.nvim_buf_call(buf, function()
                vim.cmd("silent write")
            end)
        end)
        vim.b[buf].field_notes_autosaving = was_autosaving
        if not ok then
            vim.notify("Could not autosave field note: " .. tostring(write_err), vim.log.levels.WARN)
        end
    end

    vim.b[buf].field_notes_autosave_timer = true
    autosave:start(10000, 10000, function()
        vim.schedule(save_if_safe)
    end)
    vim.api.nvim_create_autocmd("InsertLeave", {
        group = group,
        callback = function()
            if autosave_pending then
                vim.schedule(save_if_safe)
            end
        end,
    })
    vim.api.nvim_create_autocmd({ "BufReadPost", "BufWritePost" }, {
        buffer = buf,
        group = group,
        callback = remember_disk_version,
    })
    vim.api.nvim_create_autocmd("BufWipeout", {
        buffer = buf,
        group = group,
        once = true,
        callback = function()
            vim.b[buf].field_notes_autosave_timer = nil
            autosave:stop()
            autosave:close()
            pcall(vim.api.nvim_del_augroup_by_id, group)
        end,
    })
end
