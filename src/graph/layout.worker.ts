import { layout } from './layout'
self.onmessage = ({ data: { visual, mode, tree, compact } }) => {
  postMessage(layout(visual, mode, tree, compact))
}
