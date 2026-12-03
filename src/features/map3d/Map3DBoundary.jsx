import { Component } from 'react';

// If the 3D view cannot start (no WebGL, failed download), the rest of the app keeps working.
export class Map3DBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="map3d map3d-fallback" role="alert">
        <p>No se ha podido abrir la vista 3D en este dispositivo.</p>
        <button type="button" className="map3d-close" onClick={this.props.onClose}>
          ✕
        </button>
      </div>
    );
  }
}
