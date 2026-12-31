const path = require('path');
const MinimizerPlugin = require('minimizer-webpack-plugin');

module.exports = {
  mode: 'production',
  entry: './src/index.ts',
  output: {
    filename: 'index.js',
    path: path.resolve(__dirname, 'dist'),
    library: {
      name: 'GraphViewPlugin',
      type: 'umd',
      export: 'default'
    },
    globalObject: 'typeof self !== \'undefined\' ? self : this',
    umdNamedDefine: true
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx']
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: 'ts-loader',
          options: {
            transpileOnly: true
          }
        },
        exclude: /node_modules/
      }
    ]
  },
  optimization: {
    minimizer: [new MinimizerPlugin({ minify: MinimizerPlugin.terserMinify })]
  },
  externals: {
    'react': {
      root: 'React',
      commonjs2: 'React',
      commonjs: 'React',
      amd: 'React'
    },
    'react-dom': {
      root: 'ReactDOM',
      commonjs2: 'ReactDOM',
      commonjs: 'ReactDOM',
      amd: 'ReactDOM'
    },
    'lucide-react': {
      root: 'LucideReact',
      commonjs2: 'LucideReact',
      commonjs: 'LucideReact',
      amd: 'LucideReact'
    }
  }
};
