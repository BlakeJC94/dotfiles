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
    vim.cmd("Hotreload on")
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
