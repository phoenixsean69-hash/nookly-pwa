import {Component,type ReactNode} from 'react';
import {reportError} from '../../lib/errors';
import {InlineNotice} from './InlineNotice';
export class ErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return {failed:true};}
 componentDidCatch(){reportError('general','unknown');}
 render(){if(!this.state.failed)return this.props.children;return <main className="nookly-fatal"><h1>Something went wrong</h1><InlineNotice>We couldn’t open this page. Reload Nookly to try again.</InlineNotice><button className="btn" type="button" onClick={()=>window.location.reload()}>Reload Nookly</button><a href="/">Return home</a></main>;}
}
