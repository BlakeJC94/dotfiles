return {
    dir = vim.fn.stdpath("config") .. "/lua/local/execfence",
    keys = {
        {
            "<leader>x",
            function()
                require("execfence").run()
            end,
            desc = "Run code under cursor",
        },
    },
}
