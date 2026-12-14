-- https://github.com/stevearc/conform.nvim#formatters
return {
    "https://github.com/stevearc/conform.nvim",
    opts = {
        formatters_by_ft = {
            css = { "dprint" },
            dockerfile = { "dprint" },
            html = { "dprint" },
            java = { "google-java-format" },
            jinja = { "dprint" },
            json = { "jq" },
            just = { "just" },
            lua = { "stylua" },
            markdown = { "dprint" },
            python = { "ruff_fix", "ruff_format" },
            sh = { "shfmt" },
            sql = { "sqlfluff" },
            terraform = { "terraform_fmt" },
            toml = { "dprint" },
            yaml = { "dprint" },
        },
        format_on_save = function(bufnr)
            if vim.b[bufnr].field_notes_autosaving then
                return
            end
            return { timeout_ms = 1500 }
        end,
    },
}
